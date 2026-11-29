// ─────────────────────────────────────────────────────────────────────────────
// 5D.2: where the northern lights are out.
//
// Not over the whole lap: two or three stretches of road, picked for each race, where the sky
// opens up (on Hanagiri: the open slopes of the switchbacks, the pass above the tree line, the
// valley, the fields out of the village). They fade in over about 200 m as you come into a
// stretch and out as you leave it. Online every player gets the same stretches (the pick is
// seeded by the race). Pure logic: no three.js.
// ─────────────────────────────────────────────────────────────────────────────
import { rng } from '../core/math';
import { WORLD } from '../config';
import type { WorldData } from './WorldData';

export interface AuroraStretch {
  /** lap distance, km */
  a: number;
  b: number;
}

/** Hanagiri's open stretches (km): fields out of the village, the open slopes, the pass, the valley */
const HANAGIRI_OPEN: AuroraStretch[] = [
  { a: 0.35, b: 1.15 },
  { a: 3.45, b: 4.35 },
  { a: 4.45, b: 5.2 },
  { a: 5.3, b: 6.3 },
  { a: 8.3, b: 9.3 },
];

export const AURORA_FADE_KM = 0.2;

/** Pick the stretches for a race. */
export function pickAuroraStretches(world: WorldData, seed: number): AuroraStretch[] {
  const r = rng((seed >>> 0) % 2147483646 || 7);
  const lapKm = world.trackLength / 1000;
  let pool: AuroraStretch[];
  if (world.field) pool = HANAGIRI_OPEN.slice();
  else {
    // a flat circuit: five even slices of the lap, each 30 % of a fifth long
    pool = [];
    for (let k = 0; k < 5; k++) pool.push({ a: (k / 5) * lapKm, b: (k / 5 + 0.14) * lapKm });
  }
  const n = 2 + (r() < 0.45 ? 1 : 0);
  const out: AuroraStretch[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
  return out.sort((x, y) => x.a - y.a);
}

/** 0..1: how much of the aurora shows at this sample of the lap. */
export function auroraAt(world: WorldData, list: AuroraStretch[], index: number): number {
  const N = world.samples.length;
  const km = ((((index - world.startIndex) % N) + N) % N) * WORLD.sampleSpacing / 1000;
  const lap = world.trackLength / 1000;
  let k = 0;
  for (const s of list) {
    // distance into the stretch from either end (laps wrap)
    for (const off of [0, -lap, lap]) {
      const x = km + off;
      const inA = (x - (s.a - AURORA_FADE_KM)) / AURORA_FADE_KM;
      const inB = (s.b + AURORA_FADE_KM - x) / AURORA_FADE_KM;
      const v = Math.max(0, Math.min(1, inA, inB));
      if (v > k) k = v;
    }
  }
  return k * k * (3 - 2 * k);
}
