// ─────────────────────────────────────────────────────────────────────────────
// Tokyo (7B): the third venue, a real city. Shinjuku - Shibuya - Harajuku, built from open data:
// OpenStreetMap streets (© OpenStreetMap contributors, ODbL), GSI elevation (国土地理院) and the
// Project PLATEAU 3D city models (MLIT Japan). The lap (9.5 km) runs from the Shibuya crossing up
// Meiji-dori to Shinjuku 3-chome, west past the station, down Yamate-dori to Tomigaya and back
// along Inokashira-dori. The whole 6.5 × 7.4 km map can be driven; buildings are walls.
// This file is the logic side (no three.js); tokyo/CityView.ts draws it, streaming 512 m chunks.
// ─────────────────────────────────────────────────────────────────────────────
import type { VenueDef } from '../venues';
import type { WorldData } from '../WorldData';
import { HeightField } from '../hanagiri/terrain';
import { TOKYO_CONTROL, TOKYO_FIELD, TOKYO_HEIGHTS_B64 } from './data';

function b64(s: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(s);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  return new Uint8Array((globalThis as unknown as { Buffer: { from(s: string, e: string): Uint8Array } }).Buffer.from(s, 'base64'));
}
export { b64 as tokyoB64 };

let field: HeightField | null = null;
function tokyoField(): HeightField {
  if (!field) {
    const u = b64(TOKYO_HEIGHTS_B64);
    const q = new Int16Array(u.buffer, u.byteOffset, u.byteLength / 2);
    const h = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) h[i] = q[i] / 10;
    const F = TOKYO_FIELD;
    field = new HeightField(F.x0, F.z0, F.cell, F.nx, F.nz, h);
  }
  return field;
}

const control = TOKYO_CONTROL.map((p) => [p[0], p[1], p[2]]);
const cx = (Math.min(...control.map((p) => p[0])) + Math.max(...control.map((p) => p[0]))) / 2;
const cz = (Math.min(...control.map((p) => p[1])) + Math.max(...control.map((p) => p[1]))) / 2;

export const TOKYO: VenueDef = {
  id: 'tokyo',
  name: 'Tokyo',
  blurb: 'Shinjuku · Shibuya · 9.5 km city lap · open streets',
  available: true,
  control,
  start: [control[0][0], control[0][1]],
  bounds: { x: cx, z: cz, r: 3600 },
  terrain: tokyoField,
  look: 'city',
  pursuitScale: 1.3,
  pad: { x: 1e5, z: 1e5, r: 0 },
  aprons: [],
  facility(wd: WorldData): void {
    void wd;
  },
};
