// ─────────────────────────────────────────────────────────────────────────────
// Phase 9C: Tokyo's city v2 buildings in the game.
// Each chunk (tools/city/game_city3.py) carries the v2 facades packed small: vertices in first-use
// order, every stream as deltas with its bytes split into planes, so gzip can squeeze them. Here they
// are unpacked into one mesh per chunk (walls, roofs, shopfronts, signs) and one for the small
// details (balconies, ledges, rooftop units), which is only drawn near the camera.
// The shader paints every building from its material (12 Poly Haven textures in one array),
// tint, floor height and use: windows by floor and bay, lit at night by the building's use,
// shopfronts, awnings, neon signs, grime and rain; and lights it with the light Blender baked
// overnight (sky light in the alpha, the street lamps' light in the colour).
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { groundUniforms } from '../../fx/Reflections';
import { assetUrl } from '../../ui/art';

export type V2Meta = { fq?: number; nv: number; nt: number; nbody: number; npg: number; lms: number; lu: number; lv: number; i32: number; nb: number };

/** the shared uniforms of every v2 chunk */
export const tkU = {
  uTkCol: { value: emptyArray() as THREE.Texture },
  uTkNrm: { value: emptyArray() as THREE.Texture },
};

function emptyArray(): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(new Uint8Array(12 * 4).fill(150), 1, 1, 12);
  t.needsUpdate = true;
  return t;
}

let started = false;
/** 10A: a strip of square images (one under the other) as a texture array; done(t) when loaded */
export function arrayFromStrip(key: string, done: (t: THREE.DataArrayTexture) => void, srgbNote = false): void {
  void srgbNote;
  const img = new Image();
  img.onload = () => {
    const w = img.width;
    const n = Math.round(img.height / w);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = w * n;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(img, 0, 0);
    const data = new Uint8Array(x.getImageData(0, 0, w, w * n).data.buffer);
    const t = new THREE.DataArrayTexture(data, w, w, n);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.flipY = false;
    t.premultiplyAlpha = false;
    t.needsUpdate = true;
    done(t);
  };
  img.src = assetUrl(key);
}
/** 10A: the shop signs (Japanese words, made up) and the rooms seen through shop glass */
export const tkShopU = { uSignTex: { value: null as THREE.Texture | null }, uRoomTex: { value: null as THREE.Texture | null } };
function loadShopTextures(): void {
  const l = new THREE.TextureLoader();
  const s = l.load(assetUrl('tk-signs'));
  s.colorSpace = THREE.NoColorSpace;
  s.anisotropy = 4;
  s.premultiplyAlpha = false;
  tkShopU.uSignTex.value = s;
  const r = l.load(assetUrl('tk-rooms'));
  r.colorSpace = THREE.NoColorSpace;
  tkShopU.uRoomTex.value = r;
}
/** load the 12 facade materials (one strip of 512 px squares each for colour and normals) */
export function loadFacadeTextures(): void {
  if (started) return;
  started = true;
  loadShopTextures();
  const one = (key: string, slot: 'uTkCol' | 'uTkNrm') => {
    const img = new Image();
    img.onload = () => {
      const w = img.width;
      const n = Math.round(img.height / w);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = w * n;
      const x = c.getContext('2d', { willReadFrequently: true })!;
      x.drawImage(img, 0, 0);
      const data = new Uint8Array(x.getImageData(0, 0, w, w * n).data.buffer);
      const t = new THREE.DataArrayTexture(data, w, w, n);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 4;
      t.flipY = false;
      t.needsUpdate = true;
      tkU[slot].value = t;
    };
    img.src = assetUrl(key);
  };
  one('tk-fac-col', 'uTkCol');
  one('tk-fac-nrm', 'uTkNrm');
}

function unsplit16(b: Uint8Array, n: number): Uint16Array {
  const o = new Uint16Array(n);
  for (let i = 0; i < n; i++) o[i] = b[i] | (b[n + i] << 8);
  return o;
}
function unsplit32(b: Uint8Array, n: number): Uint32Array {
  const o = new Uint32Array(n);
  for (let i = 0; i < n; i++) o[i] = (b[i] | (b[n + i] << 8) | (b[2 * n + i] << 16) | (b[3 * n + i] << 24)) >>> 0;
  return o;
}
/** k planes of n uint16 deltas (running over all of them) -> n rows of k values */
function planes(b: Uint8Array, n: number, k: number, signed: boolean): Int32Array {
  const d = unsplit16(b, n * k);
  const o = new Int32Array(n * k);
  let s = 0;
  for (let p = 0; p < k; p++)
    for (let i = 0; i < n; i++) {
      s = (s + d[p * n + i]) & 0xffff;
      o[i * k + p] = signed ? (s << 16) >> 16 : s;
    }
  return o;
}

export interface V2Built {
  body: THREE.Mesh;
  detail: THREE.Mesh | null;
  dispose(): void;
}

/** unpack a chunk's v2 parts into its two meshes */
export function buildV2(parts: Record<string, ArrayLike<number>>, m: V2Meta, ox: number, oz: number, mat: THREE.Material): V2Built {
  const nv = m.nv;
  const ni = m.nt * 3;
  const u8 = (k: string) => parts[k] as Uint8Array;
  // triangles: each corner is either a new vertex (code 0) or one a little way back
  const code = m.i32 ? unsplit32(u8('vI'), ni) : unsplit16(u8('vI'), ni);
  const I = new Uint32Array(ni);
  let hw = 0;
  for (let i = 0; i < ni; i++) {
    const c = code[i];
    if (c === 0) I[i] = hw++;
    else I[i] = hw - c;
  }
  const Q = planes(u8('vP'), nv, 3, true);
  const F = planes(u8('vF'), nv, 2, true);
  const L = planes(u8('vL'), nv, 2, false);
  const fq = m.fq ?? 16;
  const pos = new Float32Array(nv * 3);
  const fac = new Float32Array(nv * 2);
  const lm = new Float32Array(nv * 2);
  for (let i = 0; i < nv; i++) {
    pos[i * 3] = Q[i * 3] / 32 + ox;
    pos[i * 3 + 1] = Q[i * 3 + 1] / 32;
    pos[i * 3 + 2] = Q[i * 3 + 2] / 32 + oz;
    fac[i * 2] = F[i * 2] / fq;
    fac[i * 2 + 1] = F[i * 2 + 1] / fq;
    lm[i * 2] = L[i * 2] / m.lu;
    lm[i * 2 + 1] = L[i * 2 + 1] / m.lv;
  }
  // kind (+16 with baked light) and building, per vertex; the building's own data from its table
  const dk = u8('vK');
  const db = unsplit16(u8('vB'), nv);
  const T = u8('vT');
  const A = new Uint8Array(nv * 4);
  const B = new Uint8Array(nv * 4);
  let k = 0;
  let b = 0;
  for (let i = 0; i < nv; i++) {
    k = (k + dk[i]) & 0xff;
    b = (b + db[i]) & 0xffff;
    const t = b * 8;
    A[i * 4] = k;
    A[i * 4 + 1] = T[t]; // material
    A[i * 4 + 2] = T[t + 5]; // use
    A[i * 4 + 3] = T[t + 6]; // seed
    B[i * 4] = T[t + 1];
    B[i * 4 + 1] = T[t + 2];
    B[i * 4 + 2] = T[t + 3]; // tint
    B[i * 4 + 3] = T[t + 4]; // storey height * 20
  }
  const attrs = {
    position: new THREE.BufferAttribute(pos, 3),
    tkF: new THREE.BufferAttribute(fac, 2),
    tkL: new THREE.BufferAttribute(lm, 2),
    tkA: new THREE.BufferAttribute(A, 4),
    tkB: new THREE.BufferAttribute(B, 4),
  };
  const geo = (from: number, to: number) => {
    const g = new THREE.BufferGeometry();
    for (const [n, a] of Object.entries(attrs)) g.setAttribute(n, a);
    g.setIndex(new THREE.BufferAttribute(I.subarray(from * 3, to * 3), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  };
  const gb = geo(0, m.nbody);
  const body = new THREE.Mesh(gb, mat);
  body.receiveShadow = true;
  let detail: THREE.Mesh | null = null;
  let gd: THREE.BufferGeometry | null = null;
  if (m.nt > m.nbody) {
    gd = geo(m.nbody, m.nt);
    detail = new THREE.Mesh(gd, mat);
    detail.receiveShadow = true;
  }
  return { body, detail, dispose: () => (gb.dispose(), gd?.dispose()) };
}

/** the v2 building material for one chunk (its own light map; every chunk shares one program) */
export function v2Material(u: Record<string, { value: unknown }>, lmTex: THREE.Texture | null): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, flatShading: true });
  const uLM = { value: lmTex };
  const uHasLM = { value: lmTex ? 1 : 0 };
  mat.customProgramCacheKey = () => 'tk-v2';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, tkU, tkShopU);
    sh.uniforms.uLM = uLM;
    sh.uniforms.uHasLM = uHasLM;
    sh.uniforms.uWet = groundUniforms.uWet;
    sh.uniforms.uTime = groundUniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 tkF;
attribute vec2 tkL;
attribute vec4 tkA;
attribute vec4 tkB;
varying vec2 vF;
varying vec2 vLM;
varying vec3 vRel;
flat varying vec4 vA;
flat varying vec4 vB;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vF = tkF;
vLM = tkL;
vA = tkA;
vB = tkB;
vRel = (modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform highp sampler2DArray uTkCol;
uniform highp sampler2DArray uTkNrm;
uniform sampler2D uSignTex;
uniform sampler2D uRoomTex;
uniform sampler2D uLM;
uniform float uHasLM;
uniform float uNight;
uniform float uSigns;
uniform float uWin;
uniform float uWet;
uniform float uTime;
varying vec2 vF;
varying vec2 vLM;
varying vec3 vRel;
flat varying vec4 vA;
flat varying vec4 vB;
float tkH(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 tkNeon(float h) {
  h = floor(h * 6.0);
  return h < 1.0 ? vec3(1.0, 0.18, 0.5) : h < 2.0 ? vec3(0.15, 0.8, 1.0) : h < 3.0 ? vec3(1.0, 0.3, 0.12)
       : h < 4.0 ? vec3(1.0, 0.85, 0.25) : h < 5.0 ? vec3(0.4, 1.0, 0.4) : vec3(0.75, 0.4, 1.0);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
// ── city v2: what this pixel is ──
vec3 tkN = normalize(cross(dFdx(vRel), dFdy(vRel)));
float tkKind = mod(vA.x, 16.0);
bool tkLit = vA.x > 15.5;
float tkMat = vA.y;
float tkUse = vA.z;
float tkSeed = vA.w;
vec3 tkTint = vB.rgb / 128.0;
float tkSh = max(2.6, vB.a / 20.0);
float tkRough = 0.85;
float tkMetal = 0.0;
vec3 tkEmit = vec3(0.0);
vec3 tkNw = tkN;
bool isWall = tkKind < 0.5;
bool isRoof = abs(tkKind - 1.0) < 0.5;
bool isDetail = abs(tkKind - 2.0) < 0.5 || abs(tkKind - 9.0) < 0.5;
bool isGlass = abs(tkKind - 3.0) < 0.5;
bool isAwning = abs(tkKind - 4.0) < 0.5;
bool isSign = abs(tkKind - 5.0) < 0.5;
bool isRail = abs(tkKind - 6.0) < 0.5;
bool isUnit = abs(tkKind - 7.0) < 0.5;
bool isShutter = abs(tkKind - 8.0) < 0.5;
float layer = isRoof ? 8.0 : (isRail || isUnit) ? 9.0 : isShutter ? 10.0 : tkMat;
bool curtain = abs(tkMat - 7.0) < 0.5 && !isRoof && !isRail && !isUnit && !isShutter;
vec2 tuv = vF * (abs(layer - 5.0) < 0.5 ? 0.7 : 0.5);
vec3 alb = pow(texture(uTkCol, vec3(tuv, layer)).rgb, vec3(2.2)) * tkTint;
vec3 nm = texture(uTkNrm, vec3(tuv, layer)).xyz * 2.0 - 1.0;
nm.xy *= 0.7;
float far = 0.0;
if (curtain) alb = vec3(0.07, 0.09, 0.11) * tkTint;
if (isUnit) alb = vec3(0.55, 0.56, 0.55);
if (isRail) alb = mix(alb, vec3(0.5, 0.52, 0.54), 0.5);
// ── walls: windows by floor and bay ──
if (isWall || curtain) {
  float bay = 2.0 + mod(tkSeed, 7.0) * 0.25;
  float gu = vF.x / bay;
  float gv = vF.y / tkSh;
  float fu = fract(gu);
  float fv = fract(gv);
  float fl = floor(gv);
  float ci = floor(gu);
  float above = step(1.0, gv);
  float px = max(fwidth(gu), fwidth(gv));
  far = smoothstep(0.12, 0.45, px);
  float win = curtain ? step(0.05, fv) * step(0.03, fu) * step(fu, 0.97)
                      : step(0.2, fu) * step(fu, 0.8) * step(0.32, fv) * step(fv, 0.8) * above;
  win = mix(win, curtain ? 0.88 : 0.29 * above, far);
  float h1 = tkH(vec3(ci, fl, tkSeed));
  float h2 = tkH(vec3(ci * 1.7, fl + 11.0, tkSeed + 5.0));
  // glass: dark and smooth by day (it shows the sky); behind some, curtains or blinds
  vec3 glass = mix(vec3(0.035, 0.045, 0.06), vec3(0.22, 0.2, 0.17), step(0.8, h2) * (1.0 - far) * 0.6);
  glass *= 1.0 - 0.5 * uNight;
  // a window frame round each pane
  float frame = curtain ? 0.0 : (1.0 - step(0.225, fu) * step(fu, 0.775) * step(0.345, fv) * step(fv, 0.775)) * win * (1.0 - far);
  alb = mix(alb, glass, win * (1.0 - frame));
  alb = mix(alb, vec3(0.32, 0.33, 0.34), frame);
  // (at night the glass shows the dark sky: far less of a mirror)
  tkRough = mix(tkRough, mix(0.12, 0.6, uNight), win * (1.0 - frame));
  tkMetal = mix(tkMetal, mix(0.35, 0.08, uNight), win * (1.0 - frame));
  nm = mix(nm, vec3(0.0, 0.0, 1.0), win);
  // night: lit windows (homes warm and sparse, offices cool and busy); the odd TV flicker
  float prob = tkUse < 0.5 ? 0.2 : tkUse < 1.5 ? 0.24 : tkUse < 2.5 ? 0.36 : 0.16;
  if (curtain) prob *= 0.6;
  vec3 wc = (tkUse > 1.5 && h2 > 0.35 ? vec3(0.55, 0.72, 1.0) : vec3(1.0, 0.6, 0.28)) * (0.25 + 0.5 * h2);
  if (tkUse < 1.5 && h2 < 0.16) wc = vec3(0.3, 0.48, 1.0) * (0.6 + 0.3 * sin(uTime * (3.0 + 9.0 * h1) + h1 * 40.0) + 0.1 * sin(uTime * 17.0 + h2 * 9.0));
  // (curtain walls: lit in smaller pieces, not whole bays)
  if (curtain) { float hc = tkH(vec3(floor(vF.x / 1.6), fl, tkSeed + 2.0)); h1 = hc; }
  float lit = mix(step(h1, prob) * win * (1.0 - frame), prob * 0.29 * above, far);
  tkEmit += wc * lit * uWin * 0.5;
  // grime: streaks running down from the ledges, dirt at the foot; rain darkens the walls
  float cs = floor(vF.x * 1.6);
  float streak = tkH(vec3(cs, 5.0, tkSeed)) * (0.65 + 0.35 * sin(vF.y * 0.3 + cs * 1.7));
  float grime = 0.14 * streak * smoothstep(0.55, 1.0, streak) * (1.0 - win) + 0.18 * (1.0 - smoothstep(0.0, 1.4, vF.y));
  alb *= 1.0 - grime;
}
// ── street level: shop glass lit warm, awnings, neon signs ──
if (isGlass) {
  // 10A: a room behind the glass (interior mapping): back wall from the room pictures, side walls,
  // floor and a ceiling of lights, seen at the right angle as you pass; lit day and night
  float bayW = 3.6;
  float bi = floor(vF.x / bayW);
  float lu = fract(vF.x / bayW) * bayW;
  float lv = clamp(vF.y, 0.0, 2.8);
  float h = tkH(vec3(bi, 3.0, tkSeed));
  float rk = floor(tkH(vec3(tkSeed, 7.0, bi * 0.37 + 1.0)) * 8.0);
  vec3 q0 = dFdx(vRel), q1 = dFdy(vRel);
  vec2 st0 = dFdx(vF), st1 = dFdy(vF);
  vec3 q1p = cross(q1, tkN), q0p = cross(tkN, q0);
  vec3 Tn = normalize(q1p * st0.x + q0p * st1.x + 1e-6);
  vec3 Bn = normalize(q1p * st0.y + q0p * st1.y + 1e-6);
  vec3 V = -normalize(vRel);
  vec3 vt = vec3(dot(V, Tn), dot(V, Bn), max(dot(V, tkN), 0.05));
  float D = 3.2, RH = 2.8;
  float tz = D / vt.z;
  float tx = vt.x > 0.0 ? lu / vt.x : (lu - bayW) / min(vt.x, -1e-4);
  float ty = vt.y > 0.0 ? lv / vt.y : (lv - RH) / min(vt.y, -1e-4);
  float t = min(tz, min(tx, ty));
  vec2 hp = vec2(lu - vt.x * t, lv - vt.y * t);
  float depth = t * vt.z / D;
  vec2 cell = vec2(mod(rk, 4.0), floor(rk / 4.0));
  vec2 ruv = vec2((cell.x + clamp(hp.x / bayW, 0.01, 0.99)) / 4.0, 1.0 - (cell.y + clamp(1.0 - hp.y / RH, 0.01, 0.99)) / 2.0);
  vec3 room = pow(texture(uRoomTex, ruv).rgb, vec3(2.2));
  if (t == ty && vt.y > 0.0) room = pow(texture(uRoomTex, vec2((cell.x + 0.5) / 4.0, 1.0 - (cell.y + 0.97) / 2.0)).rgb, vec3(2.2)) * (0.55 + 0.3 * step(0.5, fract(depth * 6.0)));
  else if (t == ty) room = vec3(1.1, 1.08, 1.0) * (0.6 + 0.6 * step(0.7, fract(hp.x * 0.9)) * step(0.5, fract(depth * 3.0)));
  else if (t == tx) room *= 0.6;
  room *= 1.0 - 0.35 * depth;
  float mull = 1.0 - step(0.03, fract(vF.x / bayW)) * step(fract(vF.x / bayW), 0.97);
  alb = mix(vec3(0.02, 0.025, 0.03), vec3(0.2, 0.2, 0.21), mull);
  tkRough = mix(0.05, 0.5, mull);
  tkMetal = mix(0.5, 0.6, mull);
  nm = vec3(0.0, 0.0, 1.0);
  vec3 sc = h < 0.3 ? vec3(1.0, 0.95, 0.85) : h < 0.55 ? vec3(0.9, 0.97, 1.0) : vec3(1.0, 0.82, 0.6);
  tkEmit += room * sc * (1.0 - mull) * (0.22 + uWin * 0.55);
}
if (isAwning) {
  float h = tkH(vec3(tkSeed, 4.0, 1.0));
  vec3 a = h < 0.25 ? vec3(0.45, 0.08, 0.07) : h < 0.45 ? vec3(0.08, 0.25, 0.14) : h < 0.65 ? vec3(0.08, 0.14, 0.32) : h < 0.8 ? vec3(0.55, 0.3, 0.06) : vec3(0.3, 0.3, 0.3);
  float stripe = step(0.5, fract(vF.x * 1.6)) * step(0.55, h) * step(h, 0.8);
  alb = mix(a, vec3(0.75, 0.73, 0.68), stripe * 0.7);
  tkRough = 0.7;
  nm = vec3(0.0, 0.0, 1.0);
}
if (isSign) {
  // 10A: sign panels from the sign atlas (vertical signs and bands with Japanese words; alpha: glow)
  float h = tkH(vec3(tkSeed, 9.0, floor(vF.x)));
  vec3 nc = tkNeon(h);
  vec4 sp = vec4(nc * 0.4, 0.3);
  if (vF.x > 999.0) {
    bool vert = vF.x < 1090.0;
    float un = clamp((vF.x - (vert ? 1000.0 : 1100.0)) / 60.0, 0.0, 1.0);
    float k = floor(vF.y / 64.0);
    float vn = clamp((vF.y - k * 64.0) / 60.0, 0.0, 1.0);
    vec2 ip = vert ? vec2((mod(k, 16.0) + un) * 128.0, floor(k / 16.0) * 512.0 + (1.0 - vn) * 512.0)
                   : vec2((mod(k, 4.0) + un) * 512.0, 1024.0 + mod(floor(k / 4.0), 10.0) * 96.0 + (1.0 - vn) * 96.0);
    sp = texture(uSignTex, vec2(ip.x / 2048.0, 1.0 - ip.y / 2048.0));
  }
  alb = pow(sp.rgb, vec3(2.2));
  tkRough = 0.3;
  nm = vec3(0.0, 0.0, 1.0);
  float flick = 0.9 + 0.1 * step(0.5, fract(tkSeed * 0.37 + floor(uTime * 0.5) * 0.13));
  tkEmit += alb * sp.a * uSigns * (0.12 + 1.5 * uNight) * flick;
}
if (isShutter) { tkMetal = 0.45; tkRough = 0.55; }
if (isUnit) { tkMetal = 0.3; tkRough = 0.5; }
if (isRoof) alb *= 0.85;
// ── the baked light: sky in the alpha, the street lamps' light in the colour ──
float sky = 0.72;
vec3 lampL = vec3(0.0);
if (uHasLM > 0.5 && tkLit) {
  vec4 l = texture(uLM, vLM);
  sky = l.a * l.a * 1.5;
  lampL = l.rgb * l.rgb * 8.0;
}
alb *= mix(0.42, 1.08, clamp(sky, 0.0, 1.2));
// wet: walls go darker and shinier in the rain
float wallF = 1.0 - smoothstep(0.3, 0.6, abs(tkN.y));
alb *= mix(1.0, 0.72, uWet * wallF);
tkRough = mix(tkRough, tkRough * 0.45, uWet);
diffuseColor.rgb = alb;
// the street lamps' light on the facades (and rooftops near them), at night
tkEmit += alb * lampL * uNight * 0.85;
// normal map (world space, from the facade coordinates' screen derivatives); fades out far away
if (!isGlass && !isAwning && !isSign && far < 0.99) {
  vec3 q0 = dFdx(vRel), q1 = dFdy(vRel);
  vec2 st0 = dFdx(tuv), st1 = dFdy(tuv);
  vec3 q1p = cross(q1, tkN), q0p = cross(tkN, q0);
  vec3 Tt = q1p * st0.x + q0p * st1.x;
  vec3 Bt = q1p * st0.y + q0p * st1.y;
  float det = max(dot(Tt, Tt), dot(Bt, Bt));
  float sc = det == 0.0 ? 0.0 : inversesqrt(det);
  nm.xy *= 1.0 - far;
  tkNw = normalize(Tt * (nm.x * sc) + Bt * (nm.y * sc) + tkN * nm.z);
}`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = tkRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = tkMetal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(tkNw, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += tkEmit;');
  };
  return mat;
}
