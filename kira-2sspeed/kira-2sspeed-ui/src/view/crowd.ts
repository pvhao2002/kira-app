import { BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, ShaderMaterial, Sphere, Vector2, Vector3, Vector4, type Texture } from 'three';
import type { Crowd, StreetHead } from '../art/load';
import { rng } from '../sim/math';
import { sample, type Track } from '../sim/track';
import { AIR, linear, type Air } from './air';
import { softEdges } from './materials';
import { footing } from './pavement';

/** The people beside the road. Each is an upright picture that turns to the camera, taken from the side the camera is on. */

/** One of them, as the graphics card gets them. */
export interface Onlooker {
  /** Metres along the road. */
  s: number;
  /** Where they stand, and their size. */
  foot: [number, number, number, number];
  /** First picture, poses, which way they face, their own beat. */
  who: [number, number, number, number];
  /** What the grey of their clothes in the picture is multiplied by; 0 for those who have only one set. */
  dyed: [number, number, number];
  /** Sun and sky there; 255 if they move all the time; 255 for the mirror image. */
  light: [number, number, number, number];
}

const GREY = new Vector3(0.3, 0.6, 0.1);

/** Everybody a street has. Whoever stands on the left is shown the other way round, so that they too turn to the road with the hand they wave. */
export function onlookers(t: Track, head: StreetHead, tables: { propLight?: ArrayLike<number> }, crowd: Crowd, seed: number): Onlooker[] {
  const random = rng(seed * 17 + 3);
  const out: Onlooker[] = [];
  head.cards.forEach(([who, x, y, z, turn, size, s], n) => {
    if (who < 0) return;
    const { cell, poses, calm, straight, dyes } = crowd.people[who];
    const [beat, pick] = [random(), random()];
    const i = sample(t, Math.round(s / t.ds));
    const left = (t.x[i] - x) * t.tz[i] + (z - t.z[i]) * t.tx[i] < 0;
    const at = (head.props.length + n) * 2;
    const dyed = dyes.length ? linear(dyes[Math.floor(pick * dyes.length)]).divideScalar(linear(dyes[0]).dot(GREY)).toArray() : [0, 0, 0];
    out.push({
      s, foot: [x, y + footing(head, left ? -1 : 1, s), z, size], who: [cell, poses, turn, beat * 97], dyed: dyed as Onlooker['dyed'],
      light: [tables.propLight?.[at] ?? 0, tables.propLight?.[at + 1] ?? 255, calm ? 0 : 255, left && !straight ? 255 : 0],
    });
  });
  return out;
}

/** At which angles another picture takes over, half way between two of them, in radians. */
export const turning = ({ sides: [a, b, c] }: Crowd): [number, number] => [((a + b) / 360) * Math.PI, ((b + c) / 360) * Math.PI];

/** All of them in one go: a square that is drawn once for each. */
export function gather(people: Onlooker[]): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('foot', new InstancedBufferAttribute(new Float32Array(people.flatMap((p) => p.foot)), 4));
  g.setAttribute('who', new InstancedBufferAttribute(new Float32Array(people.flatMap((p) => p.who)), 4));
  g.setAttribute('dyed', new InstancedBufferAttribute(new Float32Array(people.flatMap((p) => p.dyed)), 3));
  g.setAttribute('light', new InstancedBufferAttribute(new Uint8Array(people.flatMap((p) => p.light)), 4, true));
  g.instanceCount = people.length;
  const feet = people.map(({ foot: [x, y, z] }) => new Vector3(x, y + 1.1, z));
  g.boundingSphere = new Sphere().setFromPoints(feet);
  g.boundingSphere.radius += 1.6;
  return g;
}

/** They are lit like everything else on the street: the picture is their own colour, the relief says which way each spot faces. */
export function crowdMaterial(air: Air, map: Texture, relief: Texture, crowd: Crowd, night: boolean, smooth: boolean): ShaderMaterial {
  const m = new ShaderMaterial({
    uniforms: {
      ...air, map: { value: map }, relief: { value: relief }, uTime: { value: 0 }, uTexels: { value: new Vector2((map.image as ImageBitmap).width, (map.image as ImageBitmap).height) },
      uCells: { value: new Vector4(crowd.across, crowd.down, crowd.wide, crowd.high) }, uFoot: { value: crowd.foot }, uTurning: { value: new Vector2(...turning(crowd)) },
    },
    defines: { ...(night ? { NIGHT: 1 } : {}), ...(smooth ? { SMOOTH: 1 } : {}) },
    side: DoubleSide,
    vertexShader: /* glsl */ `
      ${AIR}
      attribute vec4 foot, who, light; attribute vec3 dyed;
      uniform float uTime, uFoot; uniform vec4 uCells; uniform vec2 uTurning;
      varying vec2 vUv, vLight; varying vec3 vP, vDyed, vRight, vTo;
      void main() {
        vec2 to = cameraPosition.xz - foot.xz;
        float away = max(length(to), 0.001);
        to /= away;
        float flip = light.w > 0.5 ? -1.0 : 1.0;
        // Where the camera is as they see it: 0 straight ahead, positive to their right.
        float a = (mod(who.z - atan(to.x, to.y) + PI, 2.0 * PI) - PI) * flip;
        float side = step(uTurning.x, a) + step(uTurning.y, a);
        float pose = floor(mod(uTime * 0.11 + who.w, who.y));
        float hop = 0.0;
        if (light.z > 0.5) {
          // They cheer when somebody comes near, and in between now and then.
          float rest = who.y - 2.0;
          float beat = uTime * (2.3 + fract(who.w * 7.3)) + who.w;
          bool busy = rest < 0.5 || away < 55.0 || sin(uTime * 0.6 + who.w * 5.0) > 0.1;
          pose = busy ? rest + step(0.5, fract(beat)) : 0.0;
          hop = busy ? 0.022 * abs(sin(beat * PI)) : 0.0;
        }
        float cell = who.x + pose * 3.0 + side;
        vec2 at = vec2(mod(cell + 0.5, uCells.x) - 0.5, floor((cell + 0.5) / uCells.x));
        vUv = vec2((at.x + 0.5 + position.x * flip) / uCells.x, 1.0 - (at.y + 1.0 - position.y) / uCells.y);
        vRight = vec3(to.y, 0.0, -to.x);
        vTo = vec3(to.x, 0.0, to.y);
        vP = foot.xyz + (vRight * position.x * uCells.z + vec3(0.0, position.y * uCells.w - uFoot + 0.02 + hop, 0.0)) * foot.w;
        vRight *= flip;
        vLight = light.xy; vDyed = dyed;
        gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      uniform sampler2D map, relief; uniform vec2 uTexels;
      varying vec2 vUv, vLight; varying vec3 vP, vDyed, vRight, vTo;
      void main() {
        vec4 t = texture2D(map, vUv);
        // Far away the average alpha drops below the cut; lift it so that nobody grows thin.
        vec2 g = fwidth(vUv) * uTexels;
        float a = t.a * (1.0 + 0.10 * max(0.0, log2(max(max(g.x, g.y), 1.0))));
        #ifdef SMOOTH
          a = clamp((a - 0.5) / max(fwidth(a), 0.0001) + 0.5, 0.0, 1.0);
          if (a < 0.05) discard;
        #else
          if (a < 0.5) discard;
          a = 1.0;
        #endif
        vec4 r = texture2D(relief, vUv);
        vec3 c = mix(t.rgb, dot(t.rgb, vec3(0.3, 0.6, 0.1)) * vDyed, r.a);
        vec2 q = r.rg * 2.0 - 1.0;
        vec3 n = normalize(vRight * q.x + vec3(0.0, q.y, 0.0) + vTo * sqrt(max(1.0 - dot(q, q), 0.02)));
        vec3 sky = uSky * (0.62 + 0.38 * n.y) * vLight.y;
        #ifdef NIGHT
          sky += vec3(0.48, 0.34, 0.28) * vLight.y;
        #endif
        float sun = max(dot(n, uSun), 0.0) * vLight.x * (0.35 + 0.65 * vLight.y);
        gl_FragColor = vec4(film(haze(c * 1.25 * (sky + uSunCol * sun), vP)).rgb, a);
      }`,
  });
  return smooth ? softEdges(m) : m;
}
