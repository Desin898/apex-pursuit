// 6B: real close-up detail from Poly Haven photo materials (CC0) on Hanagiri's buildings: roof tiles,
// planks, stone and concrete. Mapped by world position from three sides (no UVs needed), divided by
// the photo's mean colour and mostly taken as light and shade, so each building keeps its own colours.
// Fades out over the last stretch before `far` metres.
import * as THREE from 'three';
import { assetUrl } from '../../ui/art';

const cache = new Map<string, THREE.Texture>();
function tex(name: string): THREE.Texture {
  let t = cache.get(name);
  if (!t) {
    t = new THREE.TextureLoader().load(assetUrl(name));
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    cache.set(name, t);
  }
  return t;
}

/**
 * @param mean the photo's mean colour (linear), from tools/prep6a.py
 * @param scale metres per repeat
 * @param k strength 0..1
 */
export function addPhotoDetail(mat: THREE.Material, name: string, mean: [number, number, number], scale: number, k = 0.8, far = 120): void {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey.bind(mat);
  const uniforms = { tPd: { value: tex(name) }, uPdMean: { value: new THREE.Vector3(...mean) }, uPd: { value: new THREE.Vector3(1 / scale, k, far) } };
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPdW;\nvarying vec3 vPdN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPdW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvPdN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPdW;\nvarying vec3 vPdN;\nuniform sampler2D tPd;\nuniform vec3 uPdMean, uPd;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float fade = uPd.y * (1.0 - smoothstep(uPd.z * 0.4, uPd.z, distance(vPdW, cameraPosition)));
          if (fade > 0.001) {
            vec3 bw = pow(abs(normalize(vPdN)), vec3(4.0));
            bw /= (bw.x + bw.y + bw.z);
            vec3 p = vPdW * uPd.x;
            vec3 det = (texture2D(tPd, p.zy).rgb * bw.x + texture2D(tPd, p.xz).rgb * bw.y + texture2D(tPd, p.xy).rgb * bw.z) / uPdMean;
            det = mix(vec3(dot(det, vec3(0.299, 0.587, 0.114))), det, 0.3);
            diffuseColor.rgb *= mix(vec3(1.0), clamp(det, 0.2, 2.5), fade);
          }
        }`,
      );
  };
  mat.customProgramCacheKey = () => prevKey() + '|pd6b' + name;
  mat.needsUpdate = true;
}
