// ─────────────────────────────────────────────────────────────────────────────
// Modes (8D) — the Forza-style race types beyond circuit, sprint, touge and pursuit.
//
//  Drift zone   on your own: every drift you hold scores; the total over the laps earns a medal.
//  Time attack  on your own against the clock: your best lap against a par time for the venue.
//  Speed traps  on your own: cameras on the three fastest points of the lap; the best speed through
//               each counts, and their average earns the medal.
//  Elimination  the full grid: every time the leader starts a new lap, the last car is out.
//               (Run by Race.elimination; this file only names it.)
// ─────────────────────────────────────────────────────────────────────────────
import type { WorldData } from '../world/WorldData';
import type { RacingLine } from '../ai/RacingLine';
import { WORLD } from '../config';

export type ModeKind = 'drift' | 'time' | 'elim' | 'traps';
export type Medal = 'gold' | 'silver' | 'bronze' | null;

export const MODE_NAMES: Record<ModeKind, string> = { drift: 'Drift zone', time: 'Time attack', elim: 'Elimination', traps: 'Speed traps' };
export const MODE_BLURB: Record<ModeKind, string> = {
  drift: 'On your own · hold drifts to score · the total earns a medal',
  time: 'On your own against the clock · beat the par lap for gold',
  elim: '7 rivals · each time the leader starts a lap, the last car is out',
  traps: 'On your own · three speed cameras on the fastest points · average speed earns a medal',
};
export const isSolo = (k: string): boolean => k === 'drift' || k === 'time' || k === 'traps';

export interface Trap {
  /** sample index on the lap */
  i: number;
  /** best speed through it (km/h) */
  best: number;
}

export interface ModeRun {
  kind: ModeKind;
  /** drift points (drift) */
  score: number;
  traps: Trap[];
  /** the player's sample index last frame (to catch crossings) */
  lastI: number;
}

export function newRun(kind: ModeKind, world: WorldData, line: RacingLine): ModeRun {
  return { kind, score: 0, traps: kind === 'traps' ? placeTraps(world, line) : [], lastI: -1 };
}

/** the three fastest points on the racing line, spread round the lap */
export function placeTraps(world: WorldData, line: RacingLine): Trap[] {
  const n = world.samples.length;
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => line.v[b] - line.v[a]);
  const out: number[] = [];
  const apart = Math.floor(n / 5);
  // skip the first stretch after the start (everyone is still accelerating there)
  const start = world.startIndex;
  const fromStart = (i: number) => (i - start + n) % n;
  for (const i of idx) {
    if (fromStart(i) < n * 0.12) continue;
    if (out.every((j) => Math.min(Math.abs(i - j), n - Math.abs(i - j)) > apart)) out.push(i);
    if (out.length === 3) break;
  }
  return out.sort((a, b) => fromStart(a) - fromStart(b)).map((i) => ({ i, best: 0 }));
}

/** par time for one lap here (s): the Proving Grounds' 3.26 km takes about 70 s */
export function parLap(world: WorldData): number {
  return 70 * (world.trackLength / 3257);
}

export function medalOf(run: ModeRun, world: WorldData, laps: number, bestLap: number): { medal: Medal; value: string; label: string } {
  const lenK = world.trackLength / 3257;
  if (run.kind === 'drift') {
    const per = run.score / Math.max(1, laps) / lenK;
    const medal: Medal = per >= 6000 ? 'gold' : per >= 3500 ? 'silver' : per >= 1500 ? 'bronze' : null;
    return { medal, value: Math.round(run.score).toLocaleString('en-US'), label: 'Drift points' };
  }
  if (run.kind === 'time') {
    const par = parLap(world);
    const t = bestLap > 0 ? bestLap : Infinity;
    const medal: Medal = t <= par ? 'gold' : t <= par * 1.06 ? 'silver' : t <= par * 1.12 ? 'bronze' : null;
    return { medal, value: '', label: 'Best lap' };
  }
  if (run.kind === 'traps') {
    const got = run.traps.filter((t) => t.best > 0);
    const avg = got.length ? run.traps.reduce((a, t) => a + t.best, 0) / run.traps.length : 0;
    const medal: Medal = avg >= 260 ? 'gold' : avg >= 230 ? 'silver' : avg >= 200 ? 'bronze' : null;
    return { medal, value: `${Math.round(avg)} km/h`, label: 'Average trap speed' };
  }
  return { medal: null, value: '', label: '' };
}

export const MEDAL_BONUS: Record<string, number> = { gold: 900, silver: 500, bronze: 250 };

/**
 * Per frame for speed traps: has the player just gone through one? Returns the trap and its speed
 * (km/h) when they have.
 */
export function crossTrap(run: ModeRun, i: number, kmh: number): Trap | null {
  const last = run.lastI;
  run.lastI = i;
  if (last < 0 || run.kind !== 'traps') return null;
  for (const t of run.traps) {
    // forward over the trap's sample, by a few samples at most (not a jump across the lap)
    const d = i - last;
    if (d <= 0 || d > 40 / WORLD.sampleSpacing) continue;
    if (last < t.i && i >= t.i) {
      if (kmh > t.best) t.best = kmh;
      return t;
    }
  }
  return null;
}
