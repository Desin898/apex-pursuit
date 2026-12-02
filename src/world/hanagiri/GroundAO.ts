// ─────────────────────────────────────────────────────────────────────────────
// 6A: Hanagiri's baked ground shadows. Blender (Cycles, on the player's PC: scripts/bake_hanagiri.py
// in the Blender project) baked ambient occlusion over the land and road for 120 m either side of
// the whole 10 km road, from the game's own scenery: soft dark patches under trees and rocks, along
// guardrails and walls, round houses. Two layers: within 3 m (contact shadows, 0.5 m per pixel) and
// within 14 m (sky shadow, 1 m per pixel), each a grey atlas of 256 m tiles.
// They darken the sky light and reflections (and a little of the sun/headlight light) on the
// terrain, the road and the shoulders. Costs two texture reads per pixel and ~30 MB of video memory.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { assetUrl } from '../../ui/art';

const META = {"tile": 256, "cols": 9, "rows": 8, "x0": -5, "z0": -5, "nx": 10, "nz": 10};
const SLOTS: [number, number, number, number][] = [[-5, 2, 0, 0], [-5, 3, 1, 0], [-5, 4, 2, 0], [-4, 1, 3, 0], [-4, 2, 4, 0], [-4, 3, 5, 0], [-4, 4, 6, 0], [-3, 0, 7, 0], [-3, 1, 8, 0], [-3, 2, 0, 1], [-3, 3, 1, 1], [-2, -5, 2, 1], [-2, -4, 3, 1], [-2, -3, 4, 1], [-2, -2, 5, 1], [-2, -1, 6, 1], [-2, 0, 7, 1], [-2, 1, 8, 1], [-2, 2, 0, 2], [-2, 3, 1, 2], [-1, -5, 2, 2], [-1, -4, 3, 2], [-1, -3, 4, 2], [-1, -2, 5, 2], [-1, -1, 6, 2], [-1, 0, 7, 2], [-1, 1, 8, 2], [-1, 2, 0, 3], [-1, 3, 1, 3], [-1, 4, 2, 3], [0, -5, 3, 3], [0, -4, 4, 3], [0, -3, 5, 3], [0, -2, 6, 3], [0, -1, 7, 3], [0, 0, 8, 3], [0, 1, 0, 4], [0, 2, 1, 4], [0, 3, 2, 4], [0, 4, 3, 4], [1, -5, 4, 4], [1, -4, 5, 4], [1, -3, 6, 4], [1, -2, 7, 4], [1, -1, 8, 4], [1, 0, 0, 5], [1, 1, 1, 5], [1, 3, 2, 5], [1, 4, 3, 5], [2, -4, 4, 5], [2, -3, 5, 5], [2, -2, 6, 5], [2, -1, 7, 5], [2, 0, 8, 5], [2, 1, 0, 6], [2, 2, 1, 6], [2, 3, 2, 6], [2, 4, 3, 6], [3, -4, 4, 6], [3, -3, 5, 6], [3, -2, 6, 6], [3, -1, 7, 6], [3, 0, 8, 6], [3, 1, 0, 7], [3, 2, 1, 7], [3, 3, 2, 7], [3, 4, 3, 7], [4, 2, 4, 7], [4, 3, 5, 7], [4, 4, 6, 7]];

export const groundAOUniforms = {
  uAoNear: { value: null as THREE.Texture | null },
  uAoSky: { value: null as THREE.Texture | null },
  uAoIdx: { value: null as THREE.Texture | null },
  uAoGrid: { value: new THREE.Vector4(META.x0, META.z0, META.nx, META.nz) },
  uAoCR: { value: new THREE.Vector2(META.cols, META.rows) },
  /** strength: contact shadows, sky shadow, share of the direct light that the contact layer dims */
  uAoK: { value: new THREE.Vector3(0, 0, 0) },
};

/** grey image → one-channel texture (R8): a quarter of the memory of a normal image texture */
function grey(url: string, onDone: (t: THREE.DataTexture) => void): void {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data;
    const r = new Uint8Array(c.width * c.height);
    for (let i = 0; i < r.length; i++) r[i] = px[i * 4];
    const t = new THREE.DataTexture(r, c.width, c.height, THREE.RedFormat, THREE.UnsignedByteType);
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    onDone(t);
  };
  img.src = url;
}

let started = false;
/** Load the atlases (once) and switch the shadows on when both are in. */
export function loadGroundAO(strength = 1): void {
  if (started) return;
  started = true;
  const idx = new Uint8Array(META.nx * META.nz * 4);
  for (const [tx, tz, c, r] of SLOTS) {
    const k = ((tz - META.z0) * META.nx + (tx - META.x0)) * 4;
    idx[k] = c;
    idx[k + 1] = r;
    idx[k + 2] = 255;
  }
  const it = new THREE.DataTexture(idx, META.nx, META.nz, THREE.RGBAFormat, THREE.UnsignedByteType);
  it.needsUpdate = true;
  groundAOUniforms.uAoIdx.value = it;
  (window as unknown as { __gao?: typeof groundAOUniforms }).__gao = groundAOUniforms; // for test tools
  let n = 0;
  const done = () => {
    if (++n === 2) groundAOUniforms.uAoK.value.set(Math.min(1, 1.0 * strength), 0.8 * strength, 0.6 * strength);
  };
  grey(assetUrl('hanagiri-ao-near'), (t) => ((groundAOUniforms.uAoNear.value = t), done()));
  grey(assetUrl('hanagiri-ao-sky'), (t) => ((groundAOUniforms.uAoSky.value = t), done()));
}

/** Add the baked shadows to a material (keeps its own onBeforeCompile). */
export function addGroundAO(mat: THREE.Material): void {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    Object.assign(sh.uniforms, groundAOUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vAoW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvAoW = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vAoW;
        uniform sampler2D uAoNear, uAoSky, uAoIdx;
        uniform vec4 uAoGrid;
        uniform vec2 uAoCR;
        uniform vec3 uAoK;`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        if (uAoK.x > 0.0) {
          vec2 tc = vAoW / ${META.tile.toFixed(1)} - uAoGrid.xy;
          vec2 ti = floor(tc);
          if (ti.x >= 0.0 && ti.y >= 0.0 && ti.x < uAoGrid.z && ti.y < uAoGrid.w) {
            vec4 ix = texture2D(uAoIdx, (ti + 0.5) / uAoGrid.zw);
            if (ix.b > 0.5) {
              vec2 slot = floor(ix.rg * 255.0 + 0.5);
              vec2 f = clamp(tc - ti, 0.002, 0.998);
              vec2 auv = (slot + f) / uAoCR;
              float aN = pow(texture2D(uAoNear, auv).r, 2.2);
              float aS = pow(texture2D(uAoSky, auv).r, 2.2);
              float occ = mix(1.0, aN, uAoK.x) * mix(1.0, aS, uAoK.y);
              reflectedLight.indirectDiffuse *= occ;
              reflectedLight.indirectSpecular *= occ;
              reflectedLight.directDiffuse *= mix(1.0, aN, uAoK.z);
              reflectedLight.directSpecular *= mix(1.0, aN, uAoK.z);
            }
          }
        }`,
      );
  };
  mat.customProgramCacheKey = () => prevKey() + '|gao6a';
  mat.needsUpdate = true;
}
