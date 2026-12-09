// ─────────────────────────────────────────────────────────────────────────────
// Upgrades and the Autoshow (9B) — Forza-style: buy cars with credits, then fit parts.
//
// Credits (CR) are earned with Speed Points (the same amount) and spent; Speed Points stay a
// lifetime score. The house car's editions still unlock with Speed Points; the cars from the pack
// with a price are bought in the Autoshow. Each part has levels (Stock, Street, Sport, Race …):
// fitting one changes the car's own numbers (torque, mass, grip, brakes, aero, gearbox), so its
// performance index and class move too. Parts are per model and stay fitted until you change them.
// ─────────────────────────────────────────────────────────────────────────────
import type { VehicleParams } from '../vehicle/Cars';
import type { Settings } from '../core/Settings';
import { editionById, EDITIONS, modelOf } from '../vehicle/Cars';

export type PartId = 'engine' | 'turbo' | 'intake' | 'exhaust' | 'gearbox' | 'tyres' | 'brakes' | 'suspension' | 'weight' | 'aero';
export type Upgrades = Partial<Record<PartId, number>>;

interface Level {
  name: string;
  /** multipliers on the car's own numbers */
  k: Partial<Record<keyof VehicleParams, number>>;
  /** base cost in credits (scaled by the car's price) */
  cost: number;
}

export interface Part {
  id: PartId;
  group: 'Engine' | 'Drivetrain' | 'Platform' | 'Aero';
  name: string;
  icon: string; // a key in HUB_ICONS (or an extra one in the garage)
  blurb: string;
  levels: Level[];
}

const L = (name: string, cost: number, k: Level['k']): Level => ({ name, cost, k });

export const PARTS: Part[] = [
  { id: 'engine', group: 'Engine', name: 'Engine', icon: 'piston', blurb: 'Cams, pistons and a rebuilt head: more torque everywhere.',
    levels: [L('Stock', 0, {}), L('Street', 4000, { torque: 1.06 }), L('Sport', 9000, { torque: 1.12, redlineRpm: 1.02 }), L('Race', 18000, { torque: 1.2, redlineRpm: 1.04, mass: 1.005 }), L('Race II', 32000, { torque: 1.28, redlineRpm: 1.06, mass: 1.01 })] },
  { id: 'turbo', group: 'Engine', name: 'Forced induction', icon: 'turbo', blurb: 'A bigger turbo (or a first one): power up top, a little weight.',
    levels: [L('Stock', 0, {}), L('Sport turbo', 8000, { torque: 1.08, mass: 1.004 }), L('Race turbo', 16000, { torque: 1.15, mass: 1.008 }), L('Twin race turbo', 28000, { torque: 1.22, mass: 1.012 })] },
  { id: 'intake', group: 'Engine', name: 'Intake', icon: 'intake', blurb: 'Freer breathing: a few per cent more torque.',
    levels: [L('Stock', 0, {}), L('Street', 1500, { torque: 1.02 }), L('Sport', 3000, { torque: 1.04 }), L('Race', 6000, { torque: 1.06 })] },
  { id: 'exhaust', group: 'Engine', name: 'Exhaust', icon: 'exhaust', blurb: 'Titanium pipes: lighter, louder, a little stronger.',
    levels: [L('Stock', 0, {}), L('Street', 2000, { torque: 1.02, mass: 0.997 }), L('Sport', 4500, { torque: 1.04, mass: 0.993 }), L('Race', 9000, { torque: 1.06, mass: 0.988 })] },
  { id: 'gearbox', group: 'Drivetrain', name: 'Transmission', icon: 'gears', blurb: 'Faster shifts with less torque lost between gears.',
    levels: [L('Stock', 0, {}), L('Sport', 5000, { shiftTime: 0.75, shiftTorqueCut: 0.85 }), L('Race', 12000, { shiftTime: 0.5, shiftTorqueCut: 0.7, driveEfficiency: 1.02 })] },
  { id: 'tyres', group: 'Platform', name: 'Tyres', icon: 'wheel', blurb: 'Softer compounds: more grip in corners and under braking.',
    levels: [L('Stock', 0, {}), L('Sport', 3000, { gripAsphalt: 1.04 }), L('Semi-slick', 8000, { gripAsphalt: 1.08, brakeDecel: 1.03 }), L('Slick', 15000, { gripAsphalt: 1.12, brakeDecel: 1.05 })] },
  { id: 'brakes', group: 'Platform', name: 'Brakes', icon: 'brake', blurb: 'Bigger discs and calipers: shorter stops, later braking.',
    levels: [L('Stock', 0, {}), L('Street', 2500, { brakeDecel: 1.05 }), L('Sport', 6000, { brakeDecel: 1.1 }), L('Race', 12000, { brakeDecel: 1.16 })] },
  { id: 'suspension', group: 'Platform', name: 'Suspension', icon: 'spring', blurb: 'Stiffer springs and dampers: sharper turn-in, steadier at speed.',
    levels: [L('Stock', 0, {}), L('Street', 3000, { gripAsphalt: 1.015, dampingRatio: 1.08 }), L('Sport', 7000, { gripAsphalt: 1.03, dampingRatio: 1.16, yawInertia: 0.97 }), L('Race', 14000, { gripAsphalt: 1.05, dampingRatio: 1.25, yawInertia: 0.94 })] },
  { id: 'weight', group: 'Platform', name: 'Weight reduction', icon: 'feather', blurb: 'Carbon panels, lighter seats, no sound deadening.',
    levels: [L('Stock', 0, {}), L('Street', 3500, { mass: 0.97 }), L('Sport', 9000, { mass: 0.94 }), L('Race', 20000, { mass: 0.9, yawInertia: 0.95 })] },
  { id: 'aero', group: 'Aero', name: 'Aero', icon: 'wing', blurb: 'Splitter and wing: grip at speed, a little top speed lost.',
    levels: [L('Stock', 0, {}), L('Street', 4000, { downforce: 1.12, dragCoef: 1.02 }), L('Sport', 9000, { downforce: 1.25, dragCoef: 1.04 }), L('Race', 16000, { downforce: 1.45, dragCoef: 1.08 })] },
];

export const partById = (id: PartId): Part => PARTS.find((p) => p.id === id)!;

/** the car's numbers with its parts fitted */
export function applyUpgrades(v: VehicleParams, ups: Upgrades | undefined): VehicleParams {
  if (!ups) return v;
  const out = { ...v } as Record<string, unknown>;
  for (const p of PARTS) {
    const lv = Math.max(0, Math.min(p.levels.length - 1, ups[p.id] ?? 0));
    for (const [k, m] of Object.entries(p.levels[lv].k)) {
      if (typeof out[k] === 'number' && typeof m === 'number') out[k] = (out[k] as number) * m;
    }
  }
  // a higher redline needs the shift point with it
  if (v.redlineRpm) out.upshiftRpm = v.upshiftRpm * ((out.redlineRpm as number) / v.redlineRpm);
  return out as unknown as VehicleParams;
}

/** what a level costs on this car (dearer cars, dearer parts) */
export function partCost(p: Part, level: number, carPrice: number): number {
  const base = p.levels[level]?.cost ?? 0;
  const k = 1 + Math.sqrt(Math.max(0, carPrice) / 250000) * 0.6;
  return Math.round((base * k) / 100) * 100;
}

/** what a model's fitted parts are worth (sold back at half price when you sell the car) */
export function upgradesValue(ups: Upgrades | undefined, carPrice: number): number {
  if (!ups) return 0;
  let v = 0;
  for (const p of PARTS) for (let l = 1; l <= (ups[p.id] ?? 0); l++) v += partCost(p, l, carPrice);
  return v;
}

// ── owning cars ──────────────────────────────────────────────────────────────
/** a model's price in the Autoshow (0 = free / unlocked with Speed Points) */
export function priceOf(editionId: string): number {
  return editionById(editionId).price ?? 0;
}
/** can the player drive this edition? */
export function owns(s: Settings, editionId: string): boolean {
  const e = editionById(editionId);
  if (e.unlock > s.speedPoints) return false;
  if ((e.price ?? 0) > 0) return (s.ownedCars ?? []).includes(e.model);
  return true;
}
/** why not, in a few words ("950,000 CR", "20,000 SP"), or null when owned */
export function lockText(s: Settings, editionId: string): string | null {
  const e = editionById(editionId);
  if (e.unlock > s.speedPoints) return `${e.unlock.toLocaleString('en-US')} SP`;
  if ((e.price ?? 0) > 0 && !(s.ownedCars ?? []).includes(e.model)) return `${(e.price ?? 0).toLocaleString('en-US')} CR`;
  return null;
}
/** buy a model (all its editions); false if it can't be afforded */
export function buyCar(s: Settings, editionId: string): boolean {
  const e = editionById(editionId);
  const price = e.price ?? 0;
  if (owns(s, editionId) || e.unlock > s.speedPoints) return false;
  if ((s.credits ?? 0) < price) return false;
  s.credits = (s.credits ?? 0) - price;
  s.ownedCars = [...(s.ownedCars ?? []), e.model];
  return true;
}
/** the models you own */
export function ownedModels(s: Settings): string[] {
  return [...new Set(EDITIONS.filter((e) => owns(s, e.id)).map((e) => modelOf(e.id).id))];
}
/** fit a part level (pays the difference up, refunds half going down); false if too dear */
export function fitPart(s: Settings, model: string, part: PartId, level: number, carPrice: number): boolean {
  const ups = (s.upgrades ??= {})[model] ?? {};
  const now = ups[part] ?? 0;
  if (level === now) return true;
  let cost = 0;
  if (level > now) for (let l = now + 1; l <= level; l++) cost += partCost(partById(part), l, carPrice);
  else for (let l = level + 1; l <= now; l++) cost -= Math.round(partCost(partById(part), l, carPrice) / 2);
  if (cost > (s.credits ?? 0)) return false;
  s.credits = (s.credits ?? 0) - cost;
  s.upgrades[model] = { ...ups, [part]: level };
  return true;
}

// the player's fitted parts for the car being driven (set by the game before a race is built)
let playerUps: Upgrades | undefined;
export function setPlayerUpgrades(u: Upgrades | undefined): void {
  playerUps = u;
}
export function playerUpgrades(): Upgrades | undefined {
  return playerUps;
}
