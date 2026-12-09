// ─────────────────────────────────────────────────────────────────────────────
// 8C: liveries — stripes, two-tone, fades and side prints drawn on a car's paint in car space.
//
// The paint material gets a small shader layer: each pixel's position and normal are taken into
// the car's own space (x across, y up, z forward, from uCarInv = the body's inverse world matrix),
// and the style is a mask made from them: a racing stripe is |x| < 17 cm on everything that does
// not face sideways, a side stripe a band of height on the sides, and so on. With no textures to
// map, the same styles fit the Phantom X1 and every imported car.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';

export interface LiveryUniforms {
  uCarInv: { value: THREE.Matrix4 };
  /** half width, lowest y, highest y of the body */
  uLvBox: { value: THREE.Vector3 };
  /** rear z, front z */
  uLvZ: { value: THREE.Vector2 };
  uLvStyle: { value: number };
  uLvPrint: { value: number };
  uLvCol: { value: THREE.Color };
  uLvNum: { value: THREE.Texture | null };
}

const numTex = new Map<number, THREE.Texture>();
/** a race number drawn for the door roundel (dark on clear) */
export function numberTexture(n: number): THREE.Texture {
  let t = numTex.get(n);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#101214';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const s = String(n);
  g.font = `800 ${s.length > 1 ? 72 : 88}px Outfit, "Segoe UI", system-ui, sans-serif`;
  g.fillText(s, 64, 70);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  numTex.set(n, t);
  return t;
}

export function addLivery(m: THREE.MeshPhysicalMaterial): LiveryUniforms {
  const u: LiveryUniforms = {
    uCarInv: { value: new THREE.Matrix4() },
    uLvBox: { value: new THREE.Vector3(1, 0, 1.2) },
    uLvZ: { value: new THREE.Vector2(-2.2, 2.2) },
    uLvStyle: { value: 0 },
    uLvPrint: { value: 0 },
    uLvCol: { value: new THREE.Color(0xffffff) },
    uLvNum: { value: null },
  };
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader =
      'uniform mat4 uCarInv;\nvarying vec3 vLvP;\nvarying vec3 vLvN;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        { vec4 lvW = modelMatrix * vec4(transformed, 1.0);
          vLvP = (uCarInv * lvW).xyz;
          vLvN = mat3(uCarInv) * (mat3(modelMatrix) * objectNormal); }`,
      );
    sh.fragmentShader =
      `uniform vec3 uLvBox; uniform vec2 uLvZ; uniform float uLvStyle; uniform float uLvPrint; uniform vec3 uLvCol; uniform sampler2D uLvNum;
       varying vec3 vLvP; varying vec3 vLvN;
       float lvBand(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
      ` +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (uLvStyle > 0.5 || uLvPrint > 0.5) {
          vec3 P = vLvP;
          vec3 N = normalize(vLvN);
          float h = max(0.2, uLvBox.z - uLvBox.y);
          float yy = (P.y - uLvBox.y) / h;
          float len = max(0.5, uLvZ.y - uLvZ.x);
          float zz = (P.z - uLvZ.x) / len;
          float aa = max(0.004, fwidth(P.x) * 1.2);
          float side = smoothstep(0.5, 0.72, abs(N.x));
          float top = 1.0 - side;
          float ax = abs(P.x);
          float m = 0.0;
          int st = int(uLvStyle + 0.5);
          if (st == 1) m = (1.0 - smoothstep(0.17 - aa, 0.17 + aa, ax)) * top;
          else if (st == 2) m = (lvBand(ax, 0.045, 0.105, aa) + lvBand(ax, 0.145, 0.205, aa)) * top;
          else if (st == 3) m = side * lvBand(yy, 0.43, 0.49, fwidth(yy) * 1.2 + 0.002);
          else if (st == 4) m = smoothstep(0.585, 0.6, yy);
          else if (st == 5) m = 1.0 - smoothstep(0.12, 0.78, zz + 0.04 * sin(P.y * 9.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, uLvCol, clamp(m, 0.0, 1.0));
          int pr = int(uLvPrint + 0.5);
          if (pr == 1 && side > 0.01) {
            // a white roundel with the race number on each door
            vec2 c = vec2(uLvZ.x + len * 0.5, uLvBox.y + h * 0.36);
            float r = h * 0.17;
            vec2 q = (vec2(P.z, P.y) - c) / r;
            float d = length(q);
            float disc = (1.0 - smoothstep(0.96, 1.0, d)) * side;
            vec2 uv = vec2(P.x > 0.0 ? -q.x : q.x, q.y) * 0.62 + 0.5;
            float num = (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) ? texture2D(uLvNum, uv).a : 0.0;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94), disc);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04), num * disc);
            float ring = lvBand(d, 0.96, 1.08, 0.02) * side;
            diffuseColor.rgb = mix(diffuseColor.rgb, uLvCol, ring);
          } else if (pr == 2) {
            // speed lines: slanted bars along the front half of the sides
            float lines = step(0.55, fract((P.z * 1.0 - P.y * 1.1) * 4.0));
            float reg = lvBand(zz, 0.5, 0.9, 0.05) * lvBand(yy, 0.24, 0.56, 0.03) * side;
            float fade = smoothstep(0.5, 0.9, zz);
            diffuseColor.rgb = mix(diffuseColor.rgb, uLvCol, lines * reg * fade);
          } else if (pr == 3) {
            // a chequered band low on the sides
            float cell = 0.075;
            float ch = mod(floor(P.z / cell) + floor(P.y / cell), 2.0);
            float reg = lvBand(yy, 0.17, 0.3, 0.004) * side * lvBand(zz, 0.12, 0.88, 0.01);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.03), vec3(0.93), ch), reg);
          }
        }`,
      );
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => key() + '|livery8c';
  m.needsUpdate = true;
  return u;
}
