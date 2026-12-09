// ─────────────────────────────────────────────────────────────────────────────
// 7D: Tokyo's neighbourhoods (for free roam: the name of where you are, and the map's labels),
// and the bounds of the city map image (art/tokyo-map.webp, drawn by tools/city/map_image.py
// from OpenStreetMap data, © OpenStreetMap contributors, ODbL).
// ─────────────────────────────────────────────────────────────────────────────
import { TOKYO_GEO } from './data';

export const TOKYO_MAP_BOUNDS = { x0: -3255.6, z0: -3704.23, x1: 3257.09, z1: 3705.77 };

/** name, latitude, longitude, and whether it's a big one (shown at every zoom on the map) */
const RAW: [string, number, number, boolean][] = [
  ['Shibuya', 35.6595, 139.7005, true],
  ['Shinjuku', 35.6909, 139.7003, true],
  ['Nishi-Shinjuku', 35.6896, 139.6917, false],
  ['Shin-Okubo', 35.7012, 139.7003, false],
  ['Harajuku', 35.6702, 139.7027, true],
  ['Omotesando', 35.6652, 139.7123, false],
  ['Aoyama', 35.6702, 139.7202, false],
  ['Yoyogi', 35.683, 139.702, true],
  ['Sendagaya', 35.6812, 139.7113, false],
  ['Yotsuya', 35.686, 139.73, false],
  ['Ichigaya', 35.6913, 139.7357, false],
  ['Akasaka', 35.6764, 139.737, true],
  ['Roppongi', 35.6628, 139.7314, true],
  ['Azabu', 35.6551, 139.7357, false],
  ['Hiroo', 35.6505, 139.722, false],
  ['Ebisu', 35.6467, 139.7101, true],
  ['Daikanyama', 35.6488, 139.7035, false],
  ['Nakameguro', 35.6441, 139.6988, false],
  ['Ikejiri', 35.6505, 139.6846, false],
  ['Tomigaya', 35.6676, 139.6898, false],
  ['Hatsudai', 35.681, 139.686, false],
  ['Sasazuka', 35.6737, 139.6673, false],
  ['Shimokitazawa', 35.6613, 139.668, true],
  ['Meguro', 35.6339, 139.7157, true],
  ['Kagurazaka', 35.7016, 139.7409, false],
];

export interface District {
  name: string;
  x: number;
  z: number;
  big: boolean;
}

export const DISTRICTS: District[] = RAW.map(([name, lat, lon, big]) => ({
  name,
  x: (lon - TOKYO_GEO.lon0) * TOKYO_GEO.kx,
  z: -(lat - TOKYO_GEO.lat0) * TOKYO_GEO.kz,
  big,
}));

/** the neighbourhood you're in (the nearest centre within 1.3 km), or 'Tokyo' */
export function districtAt(x: number, z: number): string {
  let best = 'Tokyo';
  let bd = 1300;
  for (const d of DISTRICTS) {
    const r = Math.hypot(d.x - x, d.z - z);
    if (r < bd) {
      bd = r;
      best = d.name;
    }
  }
  return best;
}
