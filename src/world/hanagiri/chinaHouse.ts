// ─────────────────────────────────────────────────────────────────────────────
// 5D.1: the China house — a real model (China_HOUSE_beta, packed by tools/pack-house.py) standing
// in for some of the village's single-storey houses. Each of its eight parts is one instanced
// draw for every house; in the Snow weather its roofs and ledges whiten (a shader on up-facing
// faces, driven by the same snow cover as the rest of the mountain).
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import packs from '../../../assets/packs.json';
import bin from '../../../assets/china-house/china-house.bin';
import Forgotten1_baseColor from '../../../assets/china-house/Forgotten1-baseColor.webp';
import Forgotten1_normal from '../../../assets/china-house/Forgotten1-normal.webp';
import Peregorodki1_baseColor from '../../../assets/china-house/Peregorodki1-baseColor.webp';
import Peregorodki1_normal from '../../../assets/china-house/Peregorodki1-normal.webp';
import Roof1_normal from '../../../assets/china-house/Roof1-normal.webp';
import aiStandardSurface10SG_baseColor from '../../../assets/china-house/aiStandardSurface10SG-baseColor.webp';
import aiStandardSurface10SG_normal from '../../../assets/china-house/aiStandardSurface10SG-normal.webp';
import details1_baseColor from '../../../assets/china-house/details1-baseColor.webp';
import details1_normal from '../../../assets/china-house/details1-normal.webp';
import doors2_baseColor from '../../../assets/china-house/doors2-baseColor.webp';
import doors2_normal from '../../../assets/china-house/doors2-normal.webp';
import wall_1_1_baseColor from '../../../assets/china-house/wall_1_1-baseColor.webp';
import wall_1_1_normal from '../../../assets/china-house/wall_1_1-normal.webp';
import wall_resh3_baseColor from '../../../assets/china-house/wall_resh3-baseColor.webp';
import wall_resh3_normal from '../../../assets/china-house/wall_resh3-normal.webp';
import { mountainUniforms } from './MountainTerrain';
import { partGeo, tex, type PackPart } from './Trees5C';

const TEX: Record<string, { map: string | null; normal: string | null }> = {
  "Forgotten1": { map: Forgotten1_baseColor, normal: Forgotten1_normal },
  "Peregorodki1": { map: Peregorodki1_baseColor, normal: Peregorodki1_normal },
  "Roof1": { map: null, normal: Roof1_normal },
  "aiStandardSurface10SG": { map: aiStandardSurface10SG_baseColor, normal: aiStandardSurface10SG_normal },
  "details1": { map: details1_baseColor, normal: details1_normal },
  "doors2": { map: doors2_baseColor, normal: doors2_normal },
  "wall_1_1": { map: wall_1_1_baseColor, normal: wall_1_1_normal },
  "wall_resh3": { map: wall_resh3_baseColor, normal: wall_resh3_normal },
};
/** the model's footprint (m) at scale 1 */
export const CHINA_HOUSE = { w: 4.98, d: 4.07, h: 3.0 };

export interface HousePlace {
  x: number;
  y: number;
  z: number;
  yaw: number;
  s: number;
}

/** Build every China house at once; returns the triangles drawn. */
export function buildChinaHouses(scene: THREE.Scene, places: HousePlace[]): number {
  if (!places.length) return 0;
  const P = (packs as unknown as { china: { parts: Record<string, PackPart & { tris: number }> } }).china.parts;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  let tris = 0;
  for (const [name, part] of Object.entries(P)) {
    const t = TEX[name] ?? { map: null, normal: null };
    const roof = name === 'Roof1';
    const mat = new THREE.MeshStandardMaterial({
      color: roof ? 0x3a332c : 0xffffff,
      map: t.map ? tex(t.map) : null,
      normalMap: t.normal ? tex(t.normal, false) : null,
      roughness: roof ? 0.7 : 0.85,
      metalness: 0,
      side: THREE.DoubleSide,
      alphaTest: name === 'aiStandardSurface10SG' || name === 'doors2' ? 0.5 : 0,
    });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uSnowCover = mountainUniforms.uSnowCover;
      sh.vertexShader = 'varying float vUpY;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  vUpY = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal).y;');
      sh.fragmentShader = 'uniform float uSnowCover;\nvarying float vUpY;\n' + sh.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float hs = smoothstep(0.35, 0.7, vUpY) * smoothstep(0.02, 0.4, uSnowCover);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.93, 0.97), hs);
        roughnessFactor = mix(roughnessFactor, 0.75, hs);`,
      );
    };
    mat.customProgramCacheKey = () => 'china-house-5d1';
    const im = new THREE.InstancedMesh(partGeo(bin, part), mat, places.length);
    places.forEach((p, i) => im.setMatrixAt(i, m4.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, p.yaw), new THREE.Vector3(p.s, p.s, p.s))));
    im.castShadow = true;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    im.name = 'china-house';
    scene.add(im);
    tris += part.tris * places.length;
  }
  return tris;
}
