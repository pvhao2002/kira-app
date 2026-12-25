import { CustomBlending, DoubleSide, FrontSide, OneFactor, ShaderMaterial, Vector2, Vector4, ZeroFactor, type Texture } from 'three';
import { AIR, linear, type Air } from './air';

/** Houses and landmarks: their picture, lit by how much sun and sky reaches each spot. */
export function houses(air: Air, map: Texture, night: boolean): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...air, map: { value: map } },
    defines: night ? { NIGHT: 1 } : {},
    vertexShader: /* glsl */ `
      attribute vec4 light; attribute vec3 tint;
      varying vec2 vUv; varying vec3 vN, vP, vTint; varying vec2 vLight;
      void main() {
        vUv = uv; vN = normal; vTint = tint; vLight = light.xy;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vP = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      uniform sampler2D map;
      varying vec2 vUv; varying vec3 vN, vP, vTint; varying vec2 vLight;
      void main() {
        vec4 t = texture2D(map, vUv);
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

/** Furniture, trunks, wires: one colour per corner. */
export function solids(air: Air, night: boolean): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...air },
    defines: night ? { NIGHT: 1 } : {},
    vertexShader: /* glsl */ `
      ${AIR}
      attribute vec4 paint; attribute vec4 light;
      varying vec3 vC, vP;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vP = w.xyz;
        vec3 a = paint.rgb * paint.rgb;
        vec3 sky = uSky * (0.42 + 0.58 * (normal.y * 0.5 + 0.5)) * light.y;
        #ifdef NIGHT
          // Shop windows and lamps from all sides.
          sky += vec3(0.42, 0.30, 0.24) * light.y;
        #endif
        vC = a * (sky + uSunCol * max(dot(normal, uSun), 0.0) * light.x * (0.4 + 0.6 * light.y));
        #ifdef NIGHT
          // Round lanterns are brightest in the middle.
          vC = mix(vC, a * (1.6 + 4.6 * max(dot(normal, normalize(cameraPosition - w.xyz)), 0.0)), light.z);
        #else
          vC = mix(vC, a * uSky * 1.2, light.z);
        #endif
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      varying vec3 vC, vP;
      void main() { gl_FragColor = film(haze(vC, vP)); }`,
  });
}

/** Leaves, people, crowd barriers: pictures cut out by their alpha. */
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
  if (smooth) {
    m.alphaToCoverage = true;
    // The alpha is for the edges only: written into the picture it would let the page behind shine through.
    m.blending = CustomBlending;
    m.blendSrc = OneFactor;
    m.blendDst = ZeroFactor;
    m.blendSrcAlpha = m.blendDstAlpha = OneFactor;
  }
  return m;
}

const LINES = 4;

/** Road and pavement: small pictures repeated, painted lines worked out on the spot, light from the baked picture. */
export function ground(air: Air, tile: Texture, look: { tint: number; night: boolean; litter: boolean; fine: boolean }): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      ...air, tile: { value: tile }, uTint: { value: linear(look.tint) }, uTime: { value: 0 }, uPave: { value: 7 }, uEnds: { value: new Vector2() },
      uPads: { value: Array.from({ length: LINES }, () => new Vector4(-1e4, 0, 0, 0)) }, uCross: { value: Array.from({ length: LINES }, () => -1e4) },
    },
    defines: { ...(look.night ? { NIGHT: 1 } : {}), ...(look.litter ? { LITTER: 1 } : {}), ...(look.fine ? { FINE: 1 } : {}) },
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
      uniform sampler2D tile; uniform vec3 uTint; uniform float uTime, uPave; uniform vec2 uEnds; uniform vec4 uPads[${LINES}]; uniform float uCross[${LINES}];
      // road: metres along, metres to the right, half width, what it is (0 road, 1 kerb stone, 2 pavement, 3 land behind)
      varying vec4 vRoad; varying vec3 vP, vN; varying vec4 vWay; // way: direction, sharpness of the bend, unused
      float band(float x, float w, float e) { return 1.0 - smoothstep(w - e, w + e, abs(x)); }
      void main() {
        float s = vRoad.x, d = vRoad.y, hw = vRoad.z, kind = vRoad.w;
        vec2 e = fwidth(vRoad.xy) * 0.75 + 0.004;
        vec3 t = texture2D(tile, vRoad.yx / 4.8).rgb;
        vec3 far = texture2D(tile, vRoad.xy / 37.0).rgb;
        // Light first: its picture is cut into rows, so its scale has to be told.
        vec2 gx = vec2(dFdx(vRoad.x) * uRoad.y / uRoad.x, -dFdx(vRoad.y) * 0.5 / uRoad.z / uRoad.y), gy = vec2(dFdy(vRoad.x) * uRoad.y / uRoad.x, -dFdy(vRoad.y) * 0.5 / uRoad.z / uRoad.y);
        vec3 l = textureGrad(uLight, lightAt(vRoad.xy), gx, gy).rgb;
        l = l * l * uRoad.w;
        // The land behind everything is not in the picture.
        if (abs(d) > 100.0) l = uSky * 0.6 + uSunCol * 0.3;
        #ifdef NIGHT
          vec3 shade = l * 0.55;
        #else
          vec3 shade = min(l, uSky * 0.80);
        #endif
        vec4 m = vec4(0.0);
        vec2 mu = (vP.xz - uMaskAt.xy) * uMaskAt.z;
        if (max(abs(mu.x), abs(mu.y)) < 0.5) {
          vec2 uvm = mu + 0.5;
          #ifdef FINE
            float o = 0.0011;
            m = (texture2D(uMask, uvm + vec2(o, o * 0.4)) + texture2D(uMask, uvm + vec2(-o * 0.4, o)) + texture2D(uMask, uvm + vec2(-o, -o * 0.4)) + texture2D(uMask, uvm + vec2(o * 0.4, -o))) * 0.25;
          #else
            m = texture2D(uMask, uvm);
          #endif
          l = mix(l, shade, m.r) * (1.0 - 0.78 * m.g);
        }

        vec3 c; float wet = 0.0; vec3 shine = vec3(0.0);
        if (kind < 0.5) {
          float a = mix(0.070, 0.165, t.r) * mix(0.82, 1.18, far.b) * (1.0 - 0.10 * band(abs(d) - hw * 0.32, 1.1, 0.8));
          c = vec3(a, a * 0.985, a * 0.96);
          // Paint: yellow middle line, white lanes and edges, zebra crossings, the start.
          float worn = smoothstep(0.18, 0.62, t.r * 0.55 + far.r * 0.6);
          float white = band(abs(d) - (hw - 0.55), 0.075, e.y);
          float lane = band(abs(d) - hw * 0.5, 0.075, e.y) * smoothstep(0.0, e.x, 3.0 - mod(s, 7.5)) * step(7.5, hw);
          float yellow = band(abs(d) - 0.13, 0.055, e.y);
          for (int i = 0; i < ${LINES}; i++) {
            float z = s - uCross[i];
            float in_ = band(z, 1.9, e.x);
            white = max(white * (1.0 - in_), in_ * step(abs(d), hw - 0.9) * smoothstep(e.y, -e.y, abs(mod(d, 1.1) - 0.55) - 0.24));
            yellow *= 1.0 - in_; lane *= 1.0 - in_;
          }
          // Metres beyond the start line; behind the line of a loop the lap before ends.
          float lap = s - uEnds.x;
          lap = lap > uRoad.x * 0.5 ? lap - uRoad.x : lap;
          float home = s - uEnds.y;
          home = abs(home) < abs(lap) ? home : lap;
          float grid = band(lap + 3.1, 0.10, e.x) * step(abs(mod(d + 1.35, 2.7) - 1.35), 1.0) * step(abs(d), 10.8);
          float near0 = step(abs(lap), 9.0);
          white = max(max(white, lane) * (1.0 - near0 * step(abs(d), hw - 1.0)), grid);
          yellow *= 1.0 - near0;
          vec3 paint = mix(c, vec3(0.62, 0.62, 0.59), white * worn * 0.92);
          c = mix(paint, vec3(0.62, 0.40, 0.045), yellow * worn * 0.92);
          float check = band(home - 0.6, 0.8, e.x);
          vec2 q = vec2(floor(home / 0.4), floor(d / 0.4));
          c = mix(c, mod(q.x + q.y, 2.0) < 0.5 ? vec3(0.66) : vec3(0.025), check * 0.95);
          // Red and white kerbs round the bends.
          float kerb = smoothstep(0.010, 0.013, vWay.z) * smoothstep(hw - 0.62 - e.y, hw - 0.62 + e.y, abs(d));
          c = mix(c, mod(floor(s / 0.9), 2.0) < 0.5 ? vec3(0.52, 0.045, 0.035) : vec3(0.62, 0.61, 0.58), kerb * (0.75 + 0.25 * t.r));
          for (int i = 0; i < ${LINES}; i++) {
            vec4 p = uPads[i];
            vec2 u = vec2(s - p.x, d - p.y) / p.wz;
            if (max(abs(u.x), abs(u.y)) < 1.0) {
              float k = fract(u.x * 1.5 - abs(u.y) * 0.75 - uTime * 1.6);
              float on = smoothstep(0.0, 0.08, k) * smoothstep(0.55, 0.45, k);
              float rim = smoothstep(0.90, 0.95, max(abs(u.x), abs(u.y)));
              c = mix(c, vec3(0.02, 0.05, 0.09), 0.75);
              shine += vec3(0.05, 0.75, 1.5) * max(on, rim) * (0.8 + 0.4 * smoothstep(1.0, 0.0, abs(u.x)));
            }
          }
          wet = 1.0;
        } else if (kind < 1.5) {
          c = vec3(0.40, 0.39, 0.37) * mix(0.75, 1.1, t.g);
        } else {
          c = uTint * 0.74 * mix(0.45, 1.45, t.g) * mix(0.80, 1.20, far.b);
          if (kind > 2.5) c = uTint * 0.55 * mix(0.8, 1.15, far.b);
        }
        #ifdef LITTER
          vec2 g = vRoad.xy / 0.34;
          vec2 id = floor(g);
          float h = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
          vec2 o2 = fract(g) - 0.5 - (vec2(fract(h * 17.0), fract(h * 31.0)) - 0.5) * 0.5;
          float turn = h * 40.0;
          o2 = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * o2;
          float lie = smoothstep(0.35, 1.0, abs(d) / hw) * 0.42 + 0.03;
          float leaf = step(1.0 - lie, fract(h * 7.0)) * smoothstep(0.05, 0.0, length(o2 * vec2(1.0, 2.1)) - 0.16);
          c = mix(c, mix(vec3(0.50, 0.27, 0.03), vec3(0.34, 0.12, 0.02), fract(h * 3.0)), leaf * exp(-e.x * 12.0));
        #endif
        c *= l;

        #ifdef FINE
        vec3 v = normalize(cameraPosition - vP);
        vec3 n = normalize(vN + vec3(t.r - 0.5, 0.0, t.b - 0.5) * 0.05 * wet);
        float up = max(dot(n, v), 0.0);
        vec3 r = reflect(-v, n);
        r.y = max(r.y, 0.01);
        vec3 at = vec3(s, d, 0.05);
        #ifdef NIGHT
          float f = (0.05 + 0.75 * pow(1.0 - up, 4.0)) * wet * mix(0.55, 1.1, smoothstep(0.35, 0.65, far.b));
          c = c * (1.0 - f * 0.5) + street(normalize(r), at, vWay.xy, hw + uPave, 2.2 + 1.5 * t.r) * f;
        #else
          float f = 0.24 * pow(1.0 - up, 5.0) * mix(1.0, 0.6, t.r) * (0.35 + 0.65 * wet);
          c = c * (1.0 - f) + street(normalize(r), at, vWay.xy, hw + uPave, 3.5) * f;
          // The low sun glints on worn asphalt.
          float lit = clamp((dot(l, vec3(0.333)) - dot(uSky, vec3(0.30))) / max(dot(uSunCol, vec3(0.333)) * max(uSun.y, 0.05), 0.01), 0.0, 1.0);
          c += uSunCol * pow(max(dot(n, normalize(uSun + v)), 0.0), 70.0) * 0.16 * wet * lit * (0.5 + t.r);
        #endif
        #endif
        c += vec3(1.0, 0.93, 0.80) * m.b * (vec3(0.05) + c / max(dot(l, vec3(0.333)), 0.05)) * 0.9;
        gl_FragColor = film(haze(c + shine, vP));
      }`,
  });
}

/** Lake or river. */
export function water(air: Air, colour: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...air, uTime: { value: 0 }, uDeep: { value: linear(colour) } },
    vertexShader: /* glsl */ `
      varying vec3 vP;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      uniform float uTime; uniform vec3 uDeep; varying vec3 vP;
      vec2 wave(vec2 p, vec2 k, float w, float a) { return k * a * cos(dot(p, k) + uTime * w); }
      void main() {
        vec3 v = cameraPosition - vP;
        float dist = length(v); v /= dist;
        vec2 p = vP.xz;
        vec2 g = wave(p, vec2(0.9, 0.5), 1.1, 0.016) + wave(p, vec2(-0.6, 1.2), 1.4, 0.013) + wave(p, vec2(2.3, -1.4), 2.1, 0.007) + wave(p, vec2(-1.9, -2.7), 2.6, 0.006)
               + wave(p + g_(p), vec2(5.1, 3.7), 3.6, 0.0032) + wave(p, vec2(-4.3, 6.1), 4.1, 0.0028);
        g *= exp(-dist * 0.006) * 1.6;
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        float f = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 r = reflect(-v, n);
        r.y = abs(r.y) + 0.01;
        r = normalize(r);
        // The far bank stands in the water before the sky does.
        vec3 sky = dome(r, 1.5);
        vec3 bank = mix(uFog * 0.55, uDeep, 0.35);
        sky = mix(bank, sky, smoothstep(0.02, 0.11, r.y));
        vec3 c = uDeep * (uSky + uSunCol * max(uSun.y, 0.1) * 0.7);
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
