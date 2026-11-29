// ─────────────────────────────────────────────────────────────────────────────
// 5D.2: light cards that lie on the ground.
//
// The night headlight beam (a flat card 34 m long), the tail-light glow and the police cars'
// red/blue pools used to be flat planes fixed to the car. Wherever the road was not one flat
// plane over those 34 m (the start straight dips, a crest, the car squatting as it pulls away)
// the far end of the beam stood up to a metre off the road, and its edge showed as a bright
// white strip floating at roof height across the grid.
//
// Now each card is a grid of points that is laid on the ground every frame: the points follow
// the car's heading (not its pitch or roll), and each one takes the ground height under it.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { groundHeight } from '../world/ground';

/** A card of w × l metres starting z0 ahead of the origin (x across), split into a grid. */
export function groundCardGeometry(w: number, l: number, x: number, z0: number, sx = 3, sz = 10): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, l, sx, sz);
  g.rotateX(-Math.PI / 2);
  g.translate(x, 0, z0 + l / 2);
  const pa = g.getAttribute('position') as THREE.BufferAttribute;
  const base = new Float32Array(pa.count * 2);
  for (let i = 0; i < pa.count; i++) {
    base[i * 2] = pa.getX(i);
    base[i * 2 + 1] = pa.getZ(i);
  }
  g.userData.groundBase = base;
  pa.setUsage(THREE.DynamicDrawUsage);
  return g;
}

const inv = new THREE.Matrix4();

/**
 * Lay every ground card in `group` on the ground, `lift` metres above it. Call after the car's
 * transform for this frame is set. Cards without a ground grid are left alone.
 */
export function conformGroundCards(group: THREE.Object3D, lift: number): void {
  group.updateWorldMatrix(true, false);
  const m = group.matrixWorld.elements;
  // the car's heading only: its local x and z axes flattened onto the ground
  let ax = m[0];
  let az = m[2];
  let l = Math.hypot(ax, az) || 1;
  ax /= l;
  az /= l;
  let zx = m[8];
  let zz = m[10];
  l = Math.hypot(zx, zz) || 1;
  zx /= l;
  zz /= l;
  const ox = m[12];
  const oz = m[14];
  inv.copy(group.matrixWorld).invert();
  const e = inv.elements;
  for (const c of group.children) {
    const mesh = c as THREE.Mesh;
    const base = mesh.geometry?.userData.groundBase as Float32Array | undefined;
    if (!base) continue;
    mesh.frustumCulled = false;
    const pa = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = pa.array as Float32Array;
    for (let i = 0; i < pa.count; i++) {
      const bx = base[i * 2];
      const bz = base[i * 2 + 1];
      const wx = ox + ax * bx + zx * bz;
      const wz = oz + az * bx + zz * bz;
      const wy = groundHeight(wx, wz) + lift;
      arr[i * 3] = e[0] * wx + e[4] * wy + e[8] * wz + e[12];
      arr[i * 3 + 1] = e[1] * wx + e[5] * wy + e[9] * wz + e[13];
      arr[i * 3 + 2] = e[2] * wx + e[6] * wy + e[10] * wz + e[14];
    }
    pa.needsUpdate = true;
  }
}

let aoTex: THREE.CanvasTexture | null = null;
/** A soft dark oval: the shade a tyre throws on the road right round its contact patch. */
export function tyreShadeTexture(): THREE.CanvasTexture {
  if (aoTex) return aoTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.translate(32, 64);
  g.scale(1, 2);
  const grd = g.createRadialGradient(0, 0, 0, 0, 0, 30);
  grd.addColorStop(0, 'rgba(0,0,0,1)');
  grd.addColorStop(0.35, 'rgba(0,0,0,0.85)');
  grd.addColorStop(0.7, 'rgba(0,0,0,0.3)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(-32, -32, 64, 64);
  aoTex = new THREE.CanvasTexture(c);
  return aoTex;
}
