import {
  ClampToEdgeWrapping, Color, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, Vector2, Vector3, Vector4,
  type IUniform,
} from 'three';

/** What every material on the street shares: sun, sky, haze and the pictures that mirror them. */
export interface Air {
  uSun: IUniform<Vector3>;
  uSunCol: IUniform<Vector3>;
  uSky: IUniform<Vector3>;
  uFog: IUniform<Vector3>;
  /** What tall things far away fade into, instead of the haze over the road. */
  uHigh: IUniform<Vector3>;
  uGlow: IUniform<Vector3>;
  /** Haze per metre, exposure. */
  uHaze: IUniform<Vector2>;
  uDome: IUniform<Texture | null>;
  uWalls: IUniform<Texture | null>;
  uLight: IUniform<Texture | null>;
  /** Length of the lap, rows of the light picture, metres it reaches to either side, its brightest value. */
  uRoad: IUniform<Vector4>;
  /** Shadows, contact shadows and headlights of the vehicles, seen from above; centre x, z and one over the width. */
  uMask: IUniform<Texture | null>;
  uMaskAt: IUniform<Vector3>;
  /** Rain clouds: their colour, and how much of the sky they cover; 0 on a dry day. */
  uRain: IUniform<Vector4>;
  /** Index signature so that it can be spread into a material's uniforms. */
  [name: string]: IUniform;
}

export const air = (): Air => ({
  uSun: { value: new Vector3(0, 1, 0) },
  uSunCol: { value: new Vector3() },
  uSky: { value: new Vector3(1, 1, 1) },
  uFog: { value: new Vector3() },
  uHigh: { value: new Vector3() },
  uGlow: { value: new Vector3() },
  uHaze: { value: new Vector2(0.002, 1) },
  uDome: { value: null },
  uWalls: { value: null },
  uLight: { value: null },
  uRoad: { value: new Vector4(1000, 6, 22, 4) },
  uMask: { value: null },
  uMaskAt: { value: new Vector3(0, 0, 0) },
  uRain: { value: new Vector4(0, 0, 0, 0) },
});

export const linear = (hex: number): Vector3 => {
  const c = new Color().setHex(hex, SRGBColorSpace);
  return new Vector3(c.r, c.g, c.b);
};

/** `data`: numbers, not colours. */
export function texture(image: TexImageSource, { data = false, repeat = false, mips = true, sharp = 1 } = {}): Texture {
  const t = new Texture(image as ImageBitmap);
  t.colorSpace = data ? NoColorSpace : SRGBColorSpace;
  t.flipY = false; // the bitmaps are decoded upside down already
  t.wrapS = t.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping;
  t.minFilter = mips ? LinearMipmapLinearFilter : LinearFilter;
  t.generateMipmaps = mips;
  t.anisotropy = sharp;
  t.needsUpdate = true;
  return t;
}

/** Shared shader code. Lengths in metres, colours linear, 1 is white paper under an open sky. */
export const AIR = /* glsl */ `
uniform vec3 uSun, uSunCol, uSky, uFog, uHigh, uGlow;
uniform vec2 uHaze;
uniform sampler2D uDome, uWalls, uLight, uMask;
uniform vec4 uRoad, uRain;
uniform vec3 uMaskAt;
const float PI = 3.14159265;

vec3 dome(vec3 d, float lod) {
  float el = asin(clamp(d.y, -1.0, 1.0)) / (PI * 0.5);
  float v = 0.06 + 0.94 * sign(el) * pow(abs(el), 0.6667);
  vec3 c = textureLod(uDome, vec2(atan(-d.x, d.z) / (2.0 * PI), clamp(v, 0.004, 0.996)), lod).rgb;
  c *= c * 2.5;
  // The clouds of a fair day are still in there, as darker and lighter spots.
  return mix(c, uRain.rgb * (0.80 + 0.30 * smoothstep(0.0, 0.5, d.y) + 0.22 * min(dot(c, vec3(0.333)), 1.2)), uRain.w);
}

/** Where (metres along the lap, metres to the right) lies in the light picture. */
vec2 lightAt(vec2 road) {
  float q = fract(road.x / uRoad.x) * uRoad.y;
  float row = floor(q);
  return vec2((4.0 + (q - row) * 2040.0) / 2048.0, 1.0 - (row + 0.5 + clamp(road.y / uRoad.z, -0.985, 0.985) * 0.5) / uRoad.y);
}
vec3 lightOn(vec2 road, float lod) {
  vec3 c = textureLod(uLight, lightAt(road), lod).rgb;
  c *= c * uRoad.w;
  return mix(c, min(c, uSky * 0.88), uRain.w);
}

/**
 * What a surface on the street mirrors in direction r: the houses on either side, or the sky above them.
 * at: metres along the lap, metres to the right, height over the road; way: direction of travel; wall: metres from the middle to the houses.
 */
vec3 street(vec3 r, vec3 at, vec2 way, float wall, float lod) {
  vec3 c = dome(r, lod);
  float side = dot(r.xz, vec2(-way.y, way.x));
  float t = (wall - sign(side) * at.y) / max(abs(side), 0.02);
  float h = at.z + r.y * t;
  vec2 uv = vec2((at.x + dot(r.xz, way) * t) / uRoad.x, (side < 0.0 ? 0.0 : 0.5) + clamp(h / 32.0, 0.012, 0.985) * 0.5);
  vec4 w = textureLod(uWalls, uv, lod * 0.7);
  vec3 house = mix(uFog, w.rgb * w.rgb * 2.5, exp(-t * 0.012));
  return mix(c, house, w.a * smoothstep(33.0, 29.0, h));
}

vec3 haze(vec3 c, vec3 p) {
  vec3 v = p - cameraPosition;
  float d = length(v);
  float f = 1.0 - exp(-pow(d * uHaze.x, 1.35));
  vec3 far = mix(uFog, uHigh, smoothstep(0.03, 0.26, v.y / d));
  return mix(c, far + uGlow * pow(max(dot(v / d, uSun), 0.0), 6.0), f);
}

/** Exposure, film curve, display. */
vec4 film(vec3 c) {
  c *= uHaze.y;
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  return vec4(pow(c, vec3(0.4545)), 1.0);
}
`;
