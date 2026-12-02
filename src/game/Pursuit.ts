// ─────────────────────────────────────────────────────────────────────────────
// Pursuit — police, Heat and traps for a Pursuit Race (Phase 3C-3).
//
// Pacing by share of the race (not fixed laps; see game/pacing.ts):
//   lap 1            clean racing; trap gantries visible but off
//   from lap 2       speed traps live, work zones narrow the track
//   from `joinAt`    police leave the pit lane (start of lap 2 of 3, lap 3 of 5, lap 4 of 8)
//   5B.1: on a 10 km lap: cameras a quarter of the way round lap 1, police halfway round lap 1
//         (1–2 laps) or at the start of lap 2 (3 laps)
//   then Heat 1–5    more units, PIT manoeuvres and rolling blocks, roadblocks (3),
//                    spike strips and rammers (4), the helicopter (5)
// Heat rises with trap flashes, hitting police, smashing barriers and long chases; it cools
// while you are out of sight. BUSTED fills while you are slow with police close; EVADE fills
// while nothing can see you.
//
// Pure logic, fixed-step and seeded like the rest of the simulation. The online host runs the
// director; guests run this in mirror mode (units, obstacles and Heat come from the host) and
// work out their own Busted / Evade / spikes / traps locally.
// ─────────────────────────────────────────────────────────────────────────────
import { AIDriver } from '../ai/AIDriver';
import { POLICE, VEHICLE as V } from '../config';
import { clamp, rng, smoothstep, wrapAngle } from '../core/math';
import { collideCars } from '../vehicle/CarCollisions';
import { VehiclePhysics } from '../vehicle/VehiclePhysics';
import type { VehicleParams } from '../vehicle/Cars';
import { WorldData } from '../world/WorldData';
import { LapTimer } from './LapTimer';
import { pursuitPacing } from './pacing';
import { AirOne, type DropKind, type Heli } from './AirOne';
export type { Heli, Drop, DropKind } from './AirOne';
import type { NetCar, Race, RaceCar } from './Race';
import { SAKURA_TUNNELS, zoneAtKm } from '../world/hanagiri/zones';

/** cruiser: the patrol sedan; unmarked: a dark sedan from Heat 4; rammer: the heavy pickup from Heat 3 */
export type UnitKind = 'cruiser' | 'unmarked' | 'rammer';
export interface PoliceUnit {
  id: number;
  kind: UnitKind;
  car: RaceCar;
  driver: AIDriver;
  /** on the road (false: parked off the map waiting to deploy or respawn) */
  active: boolean;
  respawnIn: number;
  target: RaceCar | null;
  /** box-in side: −1 / +1, 0 = ram */
  side: number;
  slowT: number;
  /** can see its target right now */
  sees: boolean;
  /** seconds this unit is locked onto a rival that rammed it */
  aggroT: number;
  aggro: RaceCar | null;
  /** 0..1 how battered the car looks (from hits; sent to guests); 1 = wrecked */
  damage: number;
  /** seconds since the last horn blast (a blast warns before a ram) */
  hornT: number;
  /** 4F: its job in the squad round the target */
  role: SquadRole;
  /** 5D.2: sent ahead of its target to cut it off (it waits on the road until the target comes) */
  intercept: boolean;
}

/** 4F: lead = out in front slowing the target (rolling block); left / right = boxing it in from
 *  the sides; rear = ramming from behind; chase = on its own (catching up, or Heat 1) */
export type SquadRole = 'chase' | 'lead' | 'left' | 'right' | 'rear';

/** blockCar: a parked police vehicle (5D.2: the SWAT vans of a roadblock); barricade: the breakable
 *  barrier between them (5D.2) */
export type ObstacleKind = 'cone' | 'water' | 'saw' | 'jersey' | 'blockCar' | 'spikes' | 'barricade';
export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  group: 'zone' | 'roadblock' | 'spikes';
  x: number;
  z: number;
  /** unit vector of the long axis, half length along it, half depth across it */
  ax: number;
  az: number;
  hl: number;
  hd: number;
  solid: boolean;
  broken: boolean;
  /** debris motion once broken (for the renderer) */
  vx: number;
  vz: number;
  brokenAt: number;
  life: number;
  /** 4E: dropped by Air One: the flat lasts until the end of the lap */
  lapLong?: boolean;
}


export type PursuitEvent =
  | { type: 'radio'; text: string }
  | { type: 'join' }
  | { type: 'heat'; level: number }
  | { type: 'trap'; speed: number; mine: boolean }
  | { type: 'zones' }
  | { type: 'roadblock'; gap?: 'left' | 'centre' | 'right' }
  | { type: 'bounty'; amount: number; why: string }
  | { type: 'spikes' }
  | { type: 'heli' }
  | { type: 'heliLeave' }
  | { type: 'drop'; kind: DropKind }
  | { type: 'landed'; kind: DropKind; x: number; z: number }
  | { type: 'smoked'; red: boolean }
  | { type: 'boom'; x: number; z: number; mine: boolean }
  | { type: 'spiked'; mine: boolean }
  | { type: 'smash'; kind: ObstacleKind; mine: boolean }
  | { type: 'policeHit'; strength: number }
  | { type: 'busted'; fine: number; lost?: number }
  | { type: 'freed' }
  | { type: 'restart' }
  | { type: 'evaded'; bounty: number }
  | { type: 'breaker'; index: number; wrecked: number; bounty: number }
  | { type: 'wrecked'; unit: number };

/** 5D.2: obstacle kinds as sent online (append only: the index is the wire format) */
const NET_KINDS: ObstacleKind[] = ['jersey', 'blockCar', 'spikes', 'saw', 'barricade'];

const SECTOR = ['the pit straight', 'sector one', 'the back of sector one', 'sector two', 'the far side', 'sector three', 'the run to the line'];
const UNIT_NAMES = ['Unit two', 'Unit four', 'Unit six', 'Unit seven', 'Unit nine', 'Unit eleven'];

/** Police tuning: the base car scaled by a multiplier table. */
export function policeVehicle(kind: UnitKind): VehicleParams {
  const v = { ...V } as Record<string, unknown>;
  const tune = kind === 'rammer' ? POLICE.rammerTune : kind === 'unmarked' ? POLICE.unmarkedTune : POLICE.cruiserTune;
  for (const [k, m] of Object.entries(tune)) if (typeof v[k] === 'number') v[k] = (v[k] as number) * m;
  v.tractionControl = 1;
  v.brakeAssist = 1;
  return v as unknown as VehicleParams;
}

const blankInput = () => ({ throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false, analog: true, shiftUp: false, shiftDown: false });

export class Pursuit {
  readonly units: PoliceUnit[] = [];
  readonly obstacles: Obstacle[] = [];
  /** 4E: the helicopter's brain (flight, sight, drops) */
  readonly air: AirOne;
  get heli(): Heli {
    return this.air.heli;
  }
  events: PursuitEvent[] = [];
  /** shared Heat, 0..5.99 (level = floor, at least 1 once police are out) */
  heat = 0;
  /** police have joined the race */
  joined = false;
  trapsLive = false;
  zonesLive = false;
  /** local player's meters, 0..1 */
  bust = 0;
  evade = 0;
  /** >0 while the local player is busted and serving the penalty */
  bustedT = 0;
  /** police have had eyes on the local player since the last evade (Evade only counts then) */
  hot = false;
  /** seconds left of "patrol" after an evade */
  cooldown = 0;
  /** true on online guests: units / obstacles / Heat come from the host */
  mirror = false;
  /** the breakers that are down, and the lead lap they went down on */
  breakerDown: number[] = [];
  /** guest → host: counters of heat-raising things this client did (trap flashes, police hits, smashes) */
  heatReport = 0;
  // ── 4F: the local player's bounty, the search for them, and places to hide ──
  /** this race's pursuit bounty (Speed Points earned from the chase) */
  bounty = 0;
  /** what it was earned for, for the results */
  readonly bountyLog = new Map<string, number>();
  /** where the police last saw you, and how far they're searching round it */
  lastSeenX = 0;
  lastSeenZ = 0;
  searchR = 0;
  searching = false;
  /** you are in a hiding spot right now */
  hiding = false;
  /** hiding spots: the pit lane, the car park, behind the grandstands */
  readonly hideSpots: { x: number; z: number; r: number; name: string }[] = [];
  /** 5A: distances (reinforcements, roadblocks, the search) scale with the venue's size */
  private get scale(): number {
    return this.world.venue.pursuitScale ?? 1;
  }
  private bountyAcc = 0;
  private boxedFor = 0;
  private passedObs = new Set<number>();
  private obsS = new Map<number, { s: number; offset: number }>();
  private heliSaw = false;
  private hiddenAwardT = 0;
  private hitBlockT = 0;
  private rand: () => number;
  private obstacleId = 0;
  private zoneLap = -1;
  private seeT = 0;
  private trapCool: number[] = [];
  private lastIndex = new Map<RaceCar, number>();
  private roadblockT = 0;
  private spikeT = 0;
  private spiked = new Set<string>();
  private deployT = 0;
  private arresting: PoliceUnit | null = null;
  private chaseTime = 0;
  private radioT = 0;
  private lastLevel = 0;
  private time = 0;
  private breakerFall: { index: number; t: number }[] = [];

  constructor(private world: WorldData, private race: Race, seed = 7) {
    this.rand = rng(seed);
    const kinds: UnitKind[] = ['cruiser', 'cruiser', 'cruiser', 'unmarked', 'rammer', 'rammer'];
    kinds.forEach((kind, i) => {
      const physics = new VehiclePhysics(world, policeVehicle(kind));
      const driver = new AIDriver(world, race.line, 'aggressive', { grip: POLICE.chaseGrip, power: 1, nitro: false }, 500 + i * 31);
      driver.gripCap = POLICE.catchUpGrip;
      const car: RaceCar = {
        id: 100 + i, name: UNIT_NAMES[i], number: 0, isPlayer: false, paint: 0, physics, s: physics.s, driver: null,
        lap: new LapTimer(world, 0), input: blankInput(), trackIndex: 0, trackOffset: 0, trackS: 0, onTrack: false, place: 0,
        prev: { x: 0, y: -60, z: 0, yaw: 0, pitch: 0, roll: 0 }, grid: 0, remote: false, netId: `pol:${i}`, net: null, netTime: 0, netDistance: 0,
        gone: true, edition: 'police', look: race.player.look, finished: false, finishTime: 0, rejoins: 0,
      };
      this.units.push({ id: i, kind, car, driver, active: false, respawnIn: 0, target: null, side: i % 2 === 0 ? 1 : -1, slowT: 0, sees: false, aggroT: 0, aggro: null, damage: 0, hornT: 99, role: 'chase', intercept: false });
      this.park(this.units[i]);
    });
    for (let k = 0; k < world.speedTraps.length; k++) this.trapCool.push(0);
    this.air = new AirOne(world, race, (e) => {
      this.events.push(e);
      if (e.type === 'boom' && !e.mine) this.nearMissCharge(e.x, e.z);
    }, (t) => this.radio(t), this.rand, (x, z, ax, az) => {
      const o = this.newObstacle('spikes', 'spikes', x, z, ax, az, POLICE.spikeLength / 2, 0.3, POLICE.spikeLife);
      o.lapLong = true;
    });
    this.buildHideSpots();
  }

  private buildHideSpots(): void {
    const w = this.world;
    for (const h of w.hides) this.hideSpots.push({ ...h });
    if (w.parked.length) {
      let x = 0;
      let z = 0;
      for (const p of w.parked) {
        x += p.x;
        z += p.z;
      }
      x /= w.parked.length;
      z /= w.parked.length;
      let r = 10;
      for (const p of w.parked) r = Math.max(r, Math.hypot(p.x - x, p.z - z) + 5);
      this.hideSpots.push({ x, z, r: Math.min(r, 45), name: 'car park' });
    }
    for (const b of w.buildings) {
      if (b.kind !== 'pit') continue;
      const hit = w.nearestTrack(b.x, b.z);
      if (!hit) continue;
      const S = w.samples[hit.index];
      const dx = S.x - b.x;
      const dz = S.z - b.z;
      const l = Math.hypot(dx, dz) || 1;
      this.hideSpots.push({ x: b.x + (dx / l) * (b.d / 2 + 5), z: b.z + (dz / l) * (b.d / 2 + 5), r: Math.max(10, b.w / 2), name: 'pit garages' });
    }
    for (const st of w.stands) {
      const fx = Math.sin(st.yaw);
      const fz = Math.cos(st.yaw);
      this.hideSpots.push({ x: st.x - fx * (st.d / 2 + 9), z: st.z - fz * (st.d / 2 + 9), r: Math.max(10, st.w * 0.42), name: 'behind the grandstand' });
    }
  }

  /** an online guest mirrors the host (set by the session) */
  setMirror(m: boolean): void {
    this.mirror = m;
    this.air.mirror = m;
  }

  get level(): number {
    return this.joined ? clamp(Math.floor(this.heat), 1, 5) : 0;
  }

  /** humans on the grid: the local player and other players' cars */
  humans(): RaceCar[] {
    return this.race.cars.filter((c) => c.isPlayer || (c.remote && !c.netId.startsWith('ai:') && !c.gone));
  }

  private radio(text: string): void {
    this.events.push({ type: 'radio', text });
    this.radioT = 0;
  }

  private sectorName(i: number): string {
    const N = this.world.samples.length;
    const f = (((i - this.world.startIndex) % N) + N) % N / N;
    // 5D.2: the mountain's own places
    if (this.world.field) return 'the ' + zoneAtKm((f * this.world.trackLength) / 1000).name.toLowerCase();
    return SECTOR[Math.min(SECTOR.length - 1, Math.floor(f * SECTOR.length))];
  }

  private park(u: PoliceUnit): void {
    u.active = false;
    u.car.gone = true;
    u.car.physics.reset(-2000 - u.id * 20, -2000, 0);
    u.car.s.y = -60;
    u.target = null;
  }

  /** Put a unit on the circuit `back` metres behind `ref` (or at the pit exit). */
  private deploy(u: PoliceUnit, ref: RaceCar | null, back: number, lateral = 0, intercept = false): void {
    const S = this.world.samples;
    const N = S.length;
    let i: number;
    if (ref) i = (ref.trackIndex - Math.round(back / 2) + N * 4) % N;
    else i = this.world.pitExitIndex;
    // keep clear of other cars (an interceptor moves on further ahead, a reinforcement further back)
    const step = intercept ? 5 : -5;
    for (let tries = 0; tries < 20; tries++) {
      const p = S[i];
      const busy = this.race.cars.some((c) => !c.gone && Math.hypot(c.s.x - p.x, c.s.z - p.z) < 12) || this.units.some((o) => o !== u && o.active && Math.hypot(o.car.s.x - p.x, o.car.s.z - p.z) < 10) || this.inSpan(i);
      if (!busy) break;
      i = (i + step + N) % N;
    }
    const p = S[i];
    const yaw = Math.atan2(p.tx, p.tz);
    const off = lateral || (u.id % 2 === 0 ? 3 : -3);
    u.car.physics.reset(p.x + p.nx * off, p.z + p.nz * off, yaw);
    const v = intercept && ref ? Math.min(this.race.line.v[i] * 0.8, Math.max(12, ref.s.speed * POLICE.interceptPace)) : Math.min(30, this.race.line.v[i] * 0.8);
    u.intercept = intercept;
    if (intercept) {
      u.target = ref;
      u.role = 'lead';
    }
    u.car.s.vx = Math.sin(yaw) * v;
    u.car.s.vz = Math.cos(yaw) * v;
    u.car.s.gear = 3;
    u.car.physics.wet = this.race.wet;
    u.car.physics.snow = this.race.snow;
    u.driver.wetK = (1 - this.race.wet * 0.15) * (1 - this.race.snow * 0.3);
    u.driver.reset();
    u.car.gone = false;
    u.active = true;
    u.slowT = 0;
    u.damage = 0;
    u.hornT = 99;
    u.car.prev.x = u.car.s.x;
    u.car.prev.y = u.car.s.y;
    u.car.prev.z = u.car.s.z;
    u.car.prev.yaw = yaw;
  }

  /** 5D.2: inside a covered gallery, a rock shelter or on a bridge (no units or roadblocks there) */
  private inSpan(i: number, pad = 10): boolean {
    for (const sp of this.world.spans) {
      const N = this.world.samples.length;
      const a = (sp.i0 - pad + N) % N;
      const len = (((sp.i1 - sp.i0) % N) + N) % N + pad * 2;
      if ((((i - a) % N) + N) % N <= len) return true;
    }
    return false;
  }

  /** 5D.2: is the field's leader far ahead of the next car? (then the police focus on it) */
  private leaderFar(): RaceCar | null {
    const race = this.race;
    const cars = race.cars.filter((c) => !c.gone && !c.finished);
    if (cars.length < 2) return null;
    let a: RaceCar | null = null;
    let b: RaceCar | null = null;
    for (const c of cars) {
      if (!a || race.distanceOf(c) > race.distanceOf(a)) {
        b = a;
        a = c;
      } else if (!b || race.distanceOf(c) > race.distanceOf(b)) b = c;
    }
    if (!a || !b) return null;
    const gap = (race.distanceOf(a) - race.distanceOf(b)) * this.world.trackLength;
    if (!this.humans().includes(a)) return null;
    return gap > POLICE.leadFocus * this.scale ? a : null;
  }

  /**
   * 5D.2: who a unit goes after. The nearest human along the road, but the police share
   * themselves out (a car already chased by several counts as further away), and a human far
   * in the lead draws them: they focus on the leader, not the pack.
   */
  private pickTarget(u: PoliceUnit, humans: RaceCar[]): RaceCar | null {
    const lead = this.leaderFar();
    let best: RaceCar | null = null;
    let bd = 1e9;
    // 6D: every racer is fair game, the AI rivals as much as the players (online too): each unit
    // goes for the nearest one that isn't already being chased, so the police spread out
    for (const h of this.race.cars) {
      if (h.finished || h.gone) continue;
      const others = this.units.filter((o) => o !== u && o.active && o.target === h).length;
      let d = Math.abs(this.trackGap(u.car, h)) + others * 140 * this.scale;
      // players first (each player draws the nearest unit), then the rest spread over the field
      if (humans.includes(h)) d -= 320 * this.scale;
      if (h === lead) d -= 150 * this.scale;
      if (d < bd) {
        bd = d;
        best = h;
      }
    }
    return best;
  }

  private locate(c: RaceCar): void {
    const hit = this.world.nearestTrack(c.s.x, c.s.z);
    if (hit) {
      c.trackIndex = hit.index;
      c.trackOffset = hit.offset;
      c.trackS = hit.s;
      c.onTrack = Math.abs(hit.offset) < this.world.halfWidth + 3.5;
    } else c.onTrack = false;
  }

  /** Lead human's race distance in laps. */
  private leadLaps(): number {
    let d = 0;
    for (const h of this.humans()) d = Math.max(d, this.race.distanceOf(h));
    return d;
  }

  /** Called by Race.step after every racer has moved. */
  step(dt: number): void {
    const race = this.race;
    this.time += dt;
    this.radioT += dt;
    if (race.held) return;
    const me = race.player;
    const lead = this.leadLaps();
    const laps = Math.max(1, race.targetLaps);

    // ── Pacing ──
    if (!this.mirror) {
      const pace = pursuitPacing(this.world.trackLength, laps);
      if (!this.trapsLive && lead >= pace.traps) {
        this.trapsLive = true;
        this.zonesLive = true;
        this.events.push({ type: 'zones' });
        this.radio(`Dispatch: speed cameras are live, and there are road crews out on the ${this.world.venue.look === 'mountain' ? 'pass' : 'circuit'}.`);
      }
      if (!this.joined && lead >= pace.join) {
        this.joined = true;
        this.heat = Math.max(this.heat, 1);
        this.events.push({ type: 'join' });
        this.radio(`All units, suspects on ${this.world.venue.name}. ${this.world.venue.look === 'mountain' ? 'Units moving up the pass now.' : 'Rolling out of the pit lane now.'}`);
        this.deployT = 0;
      }
    }
    // work zones: built when they open, rebuilt (whole again) each new lap of the leader
    const lapNow = Math.floor(lead);
    if (this.zonesLive && lapNow !== this.zoneLap && !this.mirror) {
      this.zoneLap = lapNow;
      this.buildZones();
      for (let k = 0; k < this.breakerDown.length; k++) if (this.breakerDown[k] >= 0 && lapNow - this.breakerDown[k] >= POLICE.breakerReset) this.breakerDown[k] = -1;
    }

    // ── Heat level changes ──
    const lvl = this.level;
    if (lvl !== this.lastLevel) {
      if (lvl > this.lastLevel && this.lastLevel > 0) {
        this.events.push({ type: 'heat', level: lvl });
        const air = this.air.from;
        const lines = ['', '', 'Dispatch: Heat level two. Units, you are cleared for contact.', `Dispatch: Heat three. Setting up a roadblock ahead of the suspect${air === 3 ? ', and calling Air One' : ''}.`, 'Dispatch: Heat four. Spike strips and heavy units are authorised.', `Dispatch: Heat five. ${air === 5 ? 'Air One is in the air.' : 'Everything we have, all units.'}`];
        if (lines[lvl]) this.radio(lines[lvl]);
      }
      this.lastLevel = lvl;
    }

    // ── Director (host / offline) ──
    if (!this.mirror && this.joined) this.direct(dt);

    // ── Units ──
    for (const u of this.units) {
      if (!u.active) continue;
      const c = u.car;
      c.prev.x = c.s.x;
      c.prev.y = c.s.y;
      c.prev.z = c.s.z;
      c.prev.yaw = c.s.yaw;
      c.prev.pitch = c.s.pitch;
      c.prev.roll = c.s.roll;
      if (this.mirror) {
        race.applyRemote(c, dt);
        this.locate(c);
        continue;
      }
      this.locate(c);
      this.drive(u, dt);
      c.physics.step(c.input, dt);
      // written off: stuck, or wandered far off the circuit
      const atTarget = !!u.target && Math.hypot(u.target.s.x - c.s.x, u.target.s.z - c.s.z) < 25;
      // (5D.2: off the road on the mountain, in the snow banks or down a slope, a unit is written
      // off sooner and replaced on the road)
      u.slowT = (c.s.speed < POLICE.wreckSpeed || !c.onTrack) && !atTarget ? u.slowT + dt * (!c.onTrack && this.world.field ? 2.5 : 1) : Math.max(0, u.slowT - dt);
      if (u.slowT > POLICE.wreckTime || u.driver.wantRespawn) {
        u.driver.wantRespawn = false;
        this.park(u);
        u.respawnIn = 2;
      }
    }

    this.contacts(dt);
    this.updateObstacles(dt);
    this.traps(dt);
    this.stepAir(dt);
    this.meters(dt);
    if (!this.mirror) this.breakers(dt);
  }

  // ── Director: how many units, which tactics, traps ──
  private direct(dt: number): void {
    const race = this.race;
    const lvl = this.level;
    const humans = this.humans();
    if (!humans.length) return;
    const leader = humans.reduce((a, b) => (race.distanceOf(b) > race.distanceOf(a) ? b : a));
    // Heat: long chases warm it, being out of sight cools it
    if (this.cooldown > 0) this.cooldown -= dt;
    // 6D: Heat is the players' (the police chase the AI rivals too, but that doesn't heat it up)
    const anySees = this.units.some((u) => u.active && u.sees && u.target !== null && humans.includes(u.target)) || this.heli.sees;
    if (anySees && this.cooldown <= 0) {
      this.heat = Math.min(5.99, this.heat + POLICE.heatChase * dt);
      this.chaseTime += dt;
    } else this.heat = Math.max(1, this.heat - POLICE.heatCool * dt * (this.cooldown > 0 ? 0.3 : 1));
    // 5D.2: the longer the police are out, the more they throw at you; a runaway leader draws more
    if (this.cooldown <= 0) {
      this.heat = Math.min(5.99, this.heat + POLICE.heatTime * dt);
      if (this.leaderFar()) this.heat = Math.min(5.99, this.heat + POLICE.heatLead * dt);
    }

    // units on the road for this level
    const [wantC, wantR, wantU] = POLICE.units[lvl - 1];
    this.deployT -= dt;
    for (const u of this.units) {
      if (u.active) continue;
      if (u.respawnIn > 0) {
        u.respawnIn -= dt;
        continue;
      }
      const activeOfKind = this.units.filter((o) => o.active && o.kind === u.kind).length;
      if (activeOfKind >= (u.kind === 'cruiser' ? wantC : u.kind === 'rammer' ? wantR : wantU) || this.deployT > 0) continue;
      const first = this.units.every((o) => !o.active) && this.chaseTime < 1;
      const target = this.pickTarget(u, humans);
      if (first) this.deploy(u, null, 0);
      else if (target && this.wantInterceptor(target)) this.sendAhead(u, target);
      else this.deploy(u, target, (POLICE.spawnBehind[0] + this.rand() * (POLICE.spawnBehind[1] - POLICE.spawnBehind[0])) * this.scale);
      this.deployT = 1.3;
      if (!first && !u.intercept && this.radioT > 6) this.radio(`${this.unitName(u)}, joining the pursuit near ${this.sectorName(u.car.trackIndex)}.`);
    }
    // 5D.2: units that fell far behind come back: ahead of the target to cut it off, or close
    // behind it (out of its sight). Before, only a unit far AHEAD was moved (the sign was the
    // wrong way round), so on the 10 km mountain lap the units dropped a kilometre back and
    // stayed there, out of the race.
    for (const u of this.units) {
      if (!u.active || !u.target) continue;
      const gap = this.trackGap(u.car, u.target); // + = the target is ahead
      const behind = gap > POLICE.respawnBehind * this.scale && !u.sees;
      const passed = gap < -650 * this.scale && !u.intercept;
      if (!behind && !passed) continue;
      if (this.wantInterceptor(u.target)) this.sendAhead(u, u.target);
      else this.deploy(u, u.target, (POLICE.spawnBehind[0] + this.rand() * (POLICE.spawnBehind[1] - POLICE.spawnBehind[0])) * this.scale);
    }
    // an interceptor the target has gone past joins the chase like any other unit
    for (const u of this.units) if (u.intercept && u.active && u.target && this.trackGap(u.car, u.target) > 25) u.intercept = false;
    // 5D.2: Air One talks the ground units on to the suspect, and sends one ahead to cut them off
    this.heliCallT -= dt;
    const air = this.heli;
    const seen = this.airTarget;
    if (air.active && air.seesTarget && seen && this.heliCallT <= 0) {
      this.heliCallT = POLICE.heliCallEvery;
      const ahead = this.units.some((o) => o.active && o.target === seen && this.trackGap(o.car, seen) < -30 && this.trackGap(o.car, seen) > -500 * this.scale);
      const spare = this.units.find((o) => o.active && o.target === seen && !o.sees && this.trackGap(o.car, seen) > 160 * this.scale);
      const kmh = Math.round(seen.s.speed * 3.6);
      if (!ahead && spare) {
        this.sendAhead(spare, seen);
        this.radio(`Air One: suspect doing ${kmh} through ${this.sectorName(seen.trackIndex)}. ${this.unitName(spare)}, get ahead of them at ${this.sectorName(spare.car.trackIndex)} and block.`);
      } else if (this.radioT > 6) {
        const near = this.units.filter((o) => o.active && o.target === seen && Math.abs(this.trackGap(o.car, seen)) < 250).length;
        this.radio(`Air One: eyes on the suspect, ${kmh} through ${this.sectorName(seen.trackIndex)}. ${near ? `${near} unit${near > 1 ? 's' : ''} close behind, stay on them.` : 'No units near, closing the road ahead.'}`);
      }
    }

    // 4F: how long each human has been out of everyone's sight
    for (const h of humans) {
      const eyes = this.units.some((u) => u.active && u.sees && u.target === h) || (this.heli.active && this.heli.seesTarget);
      this.lostFor.set(h, eyes ? 0 : (this.lostFor.get(h) ?? 0) + dt);
    }
    // 4F: the squad: who leads, who boxes in, who rams
    this.squadT -= dt;
    if (this.squadT <= 0) {
      this.squadT = 1.5;
      this.assignRoles(humans);
    }

    // roadblocks and spike strips ahead of the leader (6D: roadblocks from Heat 2 on the long
    // mountain lap, Heat 3 on the short circuit; spikes from Heat 4)
    if (lvl >= (this.scale > 1.2 ? 2 : 3) && this.cooldown <= 0) {
      this.roadblockT -= dt;
      if (this.roadblockT <= 0 && !this.obstacles.some((o) => o.group === 'roadblock' && !o.broken)) {
        this.roadblockT = POLICE.roadblockEvery;
        if (this.placeRoadblock(leader)) {
          this.events.push({ type: 'roadblock', gap: this.roadblockGap()?.side });
          this.radio(`All units, roadblock is set ahead of the suspect in ${this.sectorName(leader.trackIndex + 140)}.`);
        }
      }
    }
    if (lvl >= 4 && this.cooldown <= 0) {
      this.spikeT -= dt;
      if (this.spikeT <= 0) {
        this.spikeT = POLICE.spikeEvery;
        this.placeSpikes(leader);
        this.events.push({ type: 'spikes' });
        this.radio('Spike strip is down. Let them run into it.');
      }
    }
    // a chatty dispatcher, now and then
    if (this.radioT > 16 && anySees) {
      const u = this.units.find((o) => o.active && o.sees && o.target);
      if (u && u.target) {
        const lines = [
          `${u.car.name}, suspect heading for ${this.sectorName(u.target.trackIndex + 60)}.`,
          `${u.car.name}, I'm right on them. Box them in.`,
          'Dispatch: keep the pressure on, do not let them reach the line clean.',
          `${u.car.name}, suspect is doing ${Math.round(u.target.s.speed * 3.6)} through ${this.sectorName(u.target.trackIndex)}.`,
        ];
        this.radio(lines[Math.floor(this.rand() * lines.length)]);
      }
    }
  }

  private heliCallT = 0;
  private unitName(u: PoliceUnit): string {
    return u.kind === 'rammer' ? 'SWAT unit' : u.kind === 'unmarked' ? 'Unmarked unit' : u.car.name;
  }
  /** 5D.2: does this car need (another) unit waiting for it up the road? */
  private wantInterceptor(t: RaceCar): boolean {
    const lvl = Math.max(1, this.level);
    const have = this.units.filter((o) => o.active && o.intercept && o.target === t).length;
    const total = this.units.filter((o) => o.active && o.intercept).length;
    const lead = this.leaderFar();
    return have < (t === lead ? 2 : 1) && total < POLICE.interceptors[lvl - 1];
  }
  /**
   * 5D.2: put a unit on the road ahead of its target, round a corner or over a crest where it
   * can't be seen arriving, driving on slowly until the target catches it up.
   */
  private sendAhead(u: PoliceUnit, t: RaceCar): void {
    const S = this.world.samples;
    const N = S.length;
    const [a, b] = POLICE.interceptAhead;
    let pick = (a + this.rand() * (b - a)) * this.scale;
    for (let k = 0; k < 6; k++) {
      const d = (a + (k / 5) * (b - a)) * this.scale;
      const p = S[(t.trackIndex + Math.round(d / 2)) % N];
      if (this.blocked(t.s.x, t.s.z, p.x, p.z) || Math.hypot(p.x - t.s.x, p.z - t.s.z) > POLICE.sightRange) {
        pick = d;
        break;
      }
    }
    this.deploy(u, t, -pick, 0, true);
    if (this.radioT > 5) this.radio(`${this.unitName(u)}, moving into position ahead of the suspect, ${this.sectorName(u.car.trackIndex)}.`);
  }

  // ── 4F: the roadblock's gap (from its two cruisers): where it is, and which side ──
  private roadblockNew = false;
  roadblockGap(): { x: number; z: number; side: 'left' | 'centre' | 'right'; s: number; offset: number } | null {
    const cars = this.obstacles.filter((o) => o.kind === 'blockCar' && !o.broken);
    if (cars.length < 2) return null;
    // the two cruisers either side of the gap are the closest pair
    let best: [Obstacle, Obstacle] | null = null;
    let bd = 1e9;
    for (let i = 0; i < cars.length; i++)
      for (let j = i + 1; j < cars.length; j++) {
        const d = Math.hypot(cars[i].x - cars[j].x, cars[i].z - cars[j].z);
        if (d < bd) {
          bd = d;
          best = [cars[i], cars[j]];
        }
      }
    if (!best || bd > 16) return null;
    const x = (best[0].x + best[1].x) / 2;
    const z = (best[0].z + best[1].z) / 2;
    const hit = this.world.nearestTrack(x, z);
    if (!hit) return null;
    const side = hit.offset > 1.2 ? 'left' : hit.offset < -1.2 ? 'right' : 'centre';
    return { x, z, side, s: hit.s, offset: hit.offset };
  }

  // ── 4F: squad roles ──
  private lostFor = new Map<RaceCar, number>();
  private squadT = 0;
  private squadKey = '';
  private assignRoles(humans: RaceCar[]): void {
    const lvl = this.level;
    for (const u of this.units) if (!u.active) u.role = 'chase';
    for (const h of humans) {
      const team = this.units.filter((u) => u.active && u.target === h && Math.hypot(u.car.s.x - h.s.x, u.car.s.z - h.s.z) < 110);
      for (const u of this.units) if (u.active && u.target === h && !team.includes(u)) u.role = 'chase';
      if (team.length < 2 || lvl < 2) {
        for (const u of team) u.role = 'chase';
        continue;
      }
      // how far ahead of the target each one is, along its heading
      const fx = Math.sin(h.s.yaw);
      const fz = Math.cos(h.s.yaw);
      const along = (u: PoliceUnit) => (u.car.s.x - h.s.x) * fx + (u.car.s.z - h.s.z) * fz;
      const rx = fz;
      const rz = -fx;
      const side = (u: PoliceUnit) => (u.car.s.x - h.s.x) * rx + (u.car.s.z - h.s.z) * rz;
      const free = team.slice();
      const take = (u: PoliceUnit | undefined, role: SquadRole) => {
        if (!u) return;
        u.role = role;
        free.splice(free.indexOf(u), 1);
      };
      // a heavy pickup rams from behind; the unit furthest forward gets out in front
      take(free.find((u) => u.kind === 'rammer' && along(u) < 8), 'rear');
      take(free.slice().sort((a, b) => along(b) - along(a))[0], 'lead');
      // the rest box in, each on the side it is already on
      const sides = free.slice().sort((a, b) => side(a) - side(b));
      if (sides.length) take(sides[0], side(sides[0]) > 0 ? 'right' : 'left');
      if (sides.length > 1) take(sides[sides.length - 1], sides[0].role === 'left' ? 'right' : 'left');
      for (const u of free) u.role = u.kind === 'rammer' ? 'rear' : 'chase';
      // a call from dispatch when the formation changes
      const key = team.map((u) => `${u.id}${u.role[0]}`).sort().join('');
      if (key !== this.squadKey && this.radioT > 7) {
        const lead = team.find((u) => u.role === 'lead');
        const flanks = team.filter((u) => u.role === 'left' || u.role === 'right');
        const rear = team.find((u) => u.role === 'rear');
        const name = (u: PoliceUnit) => (u.kind === 'rammer' ? 'Heavy unit' : u.kind === 'unmarked' ? 'Unmarked unit' : u.car.name);
        const bits: string[] = [];
        if (lead) bits.push(`${name(lead)}, get out in front and slow them down`);
        if (flanks.length === 2) bits.push(`${flanks.map(name).join(' and ')}, box them in`);
        else if (flanks.length === 1) bits.push(`${name(flanks[0])}, pin them on the ${flanks[0].role} side`);
        if (rear) bits.push(`${name(rear)}, hit them from behind`);
        if (bits.length >= 2) this.radio(`Dispatch: ${bits.join('. ')}.`);
      }
      this.squadKey = key;
    }
  }

  /** 4F: units boxing the target in right now (lead ahead, at least one beside); for the HUD */
  boxedIn(c: RaceCar): boolean {
    const s = c.s;
    const fx = Math.sin(s.yaw);
    const fz = Math.cos(s.yaw);
    let ahead = false;
    let beside = 0;
    for (const u of this.units) {
      if (!u.active) continue;
      const dx = u.car.s.x - s.x;
      const dz = u.car.s.z - s.z;
      const al = dx * fx + dz * fz;
      const la = Math.abs(dx * fz - dz * fx);
      if (al > 3 && al < 14 && la < 2.6) ahead = true;
      else if (Math.abs(al) < 4 && la < 4.2) beside++;
    }
    return ahead && beside >= 1;
  }

  private nearestHuman(u: PoliceUnit, humans: RaceCar[]): RaceCar | null {
    let best: RaceCar | null = null;
    let bd = 1e9;
    for (const h of humans) {
      if (h.finished && h.isPlayer) continue;
      const d = Math.abs(this.trackGap(u.car, h));
      if (d < bd) {
        bd = d;
        best = h;
      }
    }
    return best;
  }

  /** metres from a to b along the lap (+ = b is ahead of a) */
  private trackGap(a: RaceCar, b: RaceCar): number {
    const L = this.world.trackLength;
    let d = b.trackS - a.trackS;
    if (d > L / 2) d -= L;
    else if (d < -L / 2) d += L;
    return d;
  }

  // ── One unit's driving: the rival AI follows the circuit; near the target, pursuit steering ──
  private drive(u: PoliceUnit, dt: number): void {
    const race = this.race;
    const c = u.car;
    if (u.aggroT > 0) u.aggroT -= dt;
    else u.aggro = null;
    if (!u.target || (!u.intercept && this.time % 1 < dt)) u.target = u.aggro ?? this.pickTarget(u, this.humans());
    const t = u.target;
    const patrol = this.cooldown > 0 || !t || t.finished;
    // 4F: nobody has eyes on the target: they search at a careful pace along the circuit
    if (!patrol && t && (this.lostFor.get(t) ?? 0) > 2) {
      u.driver.level.grip = 0.78;
      u.driver.update(c, this.trafficFor(c, u), dt, 99, 0);
      c.input.throttle = Math.min(c.input.throttle, 0.82);
      return;
    }
    const gap = t ? this.trackGap(c, t) : 0; // + = target ahead
    // base: follow the circuit; pace depends on how far behind the target the unit is
    // (5D.2: on the mountain a little more margin: the narrow road and the drops punish a unit
    // that runs wide, and it was ending up off the road and written off)
    const mk = this.world.field ? 0.88 : 1;
    u.driver.level.grip = (patrol ? 0.66 : gap > 80 ? POLICE.catchUpGrip : POLICE.chaseGrip) * mk;
    u.driver.gripCap = POLICE.catchUpGrip * mk;
    u.driver.update(c, this.trafficFor(c, u), dt, 99, 0);
    if (patrol || !t) {
      c.input.throttle = Math.min(c.input.throttle, 0.7);
      return;
    }
    const ts = t.s;
    const s = c.s;
    const dx = ts.x - s.x;
    const dz = ts.z - s.z;
    const dist = Math.hypot(dx, dz);
    if (dist > POLICE.engageRange || !t.onTrack) {
      // 5D.2: a unit up the road from its target (sent ahead, or just in front when it joined)
      // waits for it: it rolls on slowly in its lane until the target comes up behind it
      if (gap < -25) {
        const want = Math.max(12, ts.speed * (u.intercept ? POLICE.interceptPace : 0.6));
        if (s.speed > want) {
          c.input.throttle = 0;
          c.input.brake = Math.max(c.input.brake, clamp((s.speed - want) / 8, 0, 0.6));
        } else c.input.throttle = Math.min(c.input.throttle, 0.55);
        return;
      }
      // closing in: never ease off on the straights
      if (gap > 30 && c.input.brake === 0) c.input.throttle = 1;
      return;
    }
    const lvl = this.level;
    const fx = Math.sin(ts.yaw);
    const fz = Math.cos(ts.yaw);
    const rx = fz; // target's right (x, z)
    const rz = -fx;
    const along = -(dx * fx + dz * fz); // how far the unit is ahead of the target along its heading
    const lateral = -(dx * rx + dz * rz);
    const lead = clamp(dist / 40, 0, 0.55);
    let px = ts.x + ts.vx * lead;
    let pz = ts.z + ts.vz * lead;
    let wantV = ts.speed + clamp(dist * 0.7, 0, 22);
    const role = lvl >= 2 ? u.role : 'chase';
    if (role === 'rear' || (role === 'chase' && u.kind === 'rammer')) {
      // ram: straight at the back of the car, faster than it
      px = ts.x - fx * 1.5;
      pz = ts.z - fz * 1.5;
      wantV = ts.speed + 3 + clamp(dist * 0.3, 0, 10); // 6D: a little gentler (was +6), so a good driver can shake it
    } else if (role === 'lead') {
      if (along > 5) {
        // rolling block: in front, in its lane, a little slower than it
        px = ts.x + fx * Math.min(along, 14) + ts.vx * 0.25;
        pz = ts.z + fz * Math.min(along, 14) + ts.vz * 0.25;
        wantV = Math.max(8, ts.speed - (along < 16 ? 5 : 1));
      } else {
        // get past it first, on the side it's already on
        const sd = Math.sign(lateral || u.side);
        px = ts.x + fx * 22 + rx * sd * 3.6;
        pz = ts.z + fz * 22 + rz * sd * 3.6;
        wantV = ts.speed + 12;
      }
    } else if (role === 'left' || role === 'right') {
      const sd = role === 'right' ? 1 : -1;
      if (Math.abs(along) < 3.2 && Math.abs(lateral) < 3.6 && (this.time + u.id) % 10 < 1.0) {
        // now and then a PIT: turn into the target's rear quarter
        px = ts.x - fx * 2 + rx * sd * 0.3;
        pz = ts.z - fz * 2 + rz * sd * 0.3;
        wantV = ts.speed + 1.5;
      } else {
        // alongside, door to door, matching its speed
        px = ts.x + fx * (1 + ts.speed * 0.08) + rx * sd * POLICE.boxOffset;
        pz = ts.z + fz * (1 + ts.speed * 0.08) + rz * sd * POLICE.boxOffset;
        wantV = ts.speed + clamp(-along * 0.8, -4, 10);
      }
    } else if (lvl >= 2 && Math.abs(along) < 3.2 && Math.abs(lateral) < 3.6) {
      // PIT: alongside, turn into the target's rear quarter
      px = ts.x - fx * 2 + rx * Math.sign(lateral || 1) * 0.3;
      pz = ts.z - fz * 2 + rz * Math.sign(lateral || 1) * 0.3;
      wantV = ts.speed + 1.5;
    } else if (dist < 26) {
      // box in: aim beside the target
      px += rx * u.side * POLICE.boxOffset;
      pz += rz * u.side * POLICE.boxOffset;
    }
    // 5E: the aim point stays on the road (the target's own line through a hairpin, never the
    // drop beyond it), and no unit chases faster than the circuit lets it take the coming corner:
    // on the mountain they were following the target straight off the outside of the bends
    const W = this.world;
    const hit = W.nearestTrack(px, pz, this.aimHit);
    if (hit) {
      const lim = W.halfWidth - 1.1;
      if (Math.abs(hit.offset) > lim) {
        const q = W.samples[hit.index];
        const o = Math.sign(hit.offset) * lim;
        px = q.x + q.nx * o;
        pz = q.z + q.nz * o;
      }
    }
    const bendK = clamp(Math.abs(W.samples[c.trackIndex]?.curv ?? 0) * (W.field ? 60 : 35), 0, 1); // 0 straight .. 1 tight bend
    const vLimit = u.driver.cornerV * (1.04 + 0.06 * (1 - bendK)) + (dist < 10 && role === 'rear' ? 2 : 0);
    wantV = Math.min(wantV, vLimit);
    [px, pz, wantV] = this.clearPath(u, px, pz, wantV);
    const err = wrapAngle(Math.atan2(px - s.x, pz - s.z) - s.yaw);
    const chaseSteer = clamp(-err * 2.4, -1, 1);
    // in a tight bend the racing line steers; pursuit steering only nudges
    const w = smoothstep(POLICE.engageRange, POLICE.engageRange * 0.45, dist) * (1 - 0.55 * bendK);
    c.input.steer = clamp(c.input.steer * (1 - w) + chaseSteer * w, -1, 1);
    const dv = wantV - s.speed;
    // keep the circuit's own braking for corners; otherwise chase the target's speed
    if (s.speed > vLimit + 1.5) {
      c.input.throttle = 0;
      c.input.brake = Math.max(c.input.brake, clamp((s.speed - vLimit) / 6, 0.2, 0.9));
    } else if (c.input.brake < 0.2 || dist < 18) {
      if (dv > 0) {
        c.input.throttle = clamp(0.4 + dv * 0.3, 0, 1);
        c.input.brake = 0;
      } else {
        c.input.throttle = 0;
        c.input.brake = clamp(-dv / 6, 0, 0.8);
      }
    }
    void race;
  }

  // pseudo cars standing for obstacles, so drivers steer around work zones and roadblocks
  private aimHit = { index: 0, offset: 0, s: 0 };
  private pseudo: RaceCar[] = [];
  /**
   * 6C: what a unit's driver steers round: the obstacles, the other police cars and every racer
   * except the one it is after (before, units only knew about the obstacles, and drove into
   * rivals and each other).
   */
  private unitTraffic: RaceCar[] = [];
  private trafficFor(c: RaceCar, u?: PoliceUnit): RaceCar[] {
    const out = this.unitTraffic;
    out.length = 0;
    for (const p of this.pseudo) out.push(p);
    for (const o of this.units) if (o.active && o.car !== c) out.push(o.car);
    for (const r of this.race.cars) if (r !== u?.target && !r.gone && r !== c) out.push(r);
    return out;
  }
  /**
   * 6C: in the chase, a unit going for its target steers round anything else in its way (another
   * unit, a rival) instead of through it: it aims past it on the side with more room, and does
   * not drive into the back of it.
   */
  private clearPath(u: PoliceUnit, px: number, pz: number, wantV: number): [number, number, number] {
    const s = u.car.s;
    const fx = Math.sin(s.yaw);
    const fz = Math.cos(s.yaw);
    let best = 1e9;
    let o: RaceCar | null = null;
    let olat = 0;
    const consider = (r: RaceCar) => {
      if (r === u.car || r === u.target || r.gone) return;
      const dx = r.s.x - s.x;
      const dz = r.s.z - s.z;
      const ahead = dx * fx + dz * fz;
      const lat = dx * fz - dz * fx;
      if (ahead < 1 || ahead > 9 + s.speed * 0.5 || Math.abs(lat) > 2.6) return;
      if (ahead < best) {
        best = ahead;
        o = r;
        olat = lat;
      }
    };
    for (const v of this.units) if (v.active) consider(v.car);
    for (const r of this.race.cars) consider(r);
    if (!o) return [px, pz, wantV];
    const other = o as RaceCar;
    // go round on the side away from it, a car's width and a half
    const sd = olat > 0 ? -1 : 1;
    const rx = fz;
    const rz = -fx;
    const qx = other.s.x + rx * sd * 3.2 + fx * 4;
    const qz = other.s.z + rz * sd * 3.2 + fz * 4;
    // and no faster than it until there is room (closing a little)
    const v = best < 6 ? Math.min(wantV, other.s.speed + 1) : wantV;
    return [qx, qz, v];
  }
  /** Rivals avoid police and obstacles too: Race passes this to their drivers. */
  private trafficBuf: RaceCar[] = [];
  traffic(): RaceCar[] {
    const t = this.trafficBuf;
    t.length = 0;
    for (const p of this.pseudo) t.push(p);
    for (const u of this.units) if (u.active) t.push(u.car);
    return t;
  }
  private rebuildPseudo(): void {
    this.pseudo.length = 0;
    for (const o of this.obstacles) {
      if (o.broken || o.group === 'spikes' || o.kind === 'cone' || o.kind === 'barricade') continue;
      const hit = this.world.nearestTrack(o.x, o.z);
      if (!hit) continue;
      const s = { x: o.x, z: o.z, speed: 0, yaw: 0, vx: 0, vz: 0 } as unknown as RaceCar['s'];
      this.pseudo.push({ s, trackIndex: hit.index, trackOffset: hit.offset, trackS: hit.s, onTrack: true, gone: false } as unknown as RaceCar);
    }
  }

  // ── Car contact: police against everyone, and against each other ──
  private contacts(dt: number): void {
    void dt;
    const race = this.race;
    const cars = race.cars;
    const me = race.player;
    for (const u of this.units) {
      if (!u.active) continue;
      const us = u.car.s;
      for (const c of cars) {
        if (c.gone || c.s.ghost > 0) continue;
        if (this.mirror && !c.isPlayer) continue; // a guest only resolves its own car against police
        if (c.remote && u.car.remote) continue;
        const hit = collideCars(us, c.s);
        if (c.remote) c.s.impacts.length = 0;
        if (hit <= 0) continue;
        if (c === me && hit > 3) {
          this.events.push({ type: 'policeHit', strength: hit });
          // ramming a police car raises Heat (gentle bumps from them don't)
          const meFaster = c.s.speed > us.speed + 1;
          if (meFaster || hit > 6) this.addHeat(POLICE.heatHit);
          if (this.bustedT > 0) continue;
        }
        if (!c.isPlayer && !c.remote && c.driver && hit > 3) {
          u.aggro = c; // a rival who rams police gets chased for a while
          u.aggroT = 12;
          u.target = c;
        }
        // co-op: a teammate rams the cruiser that is arresting you
        if (this.bustedT > 0 && this.arresting === u && c.remote && !c.netId.startsWith('ai:') && hit > 4 && this.bustedT > POLICE.bustPenalty - POLICE.freeWindow) {
          this.bustedT = 0;
          this.bust = 0;
          this.arresting = null;
          this.events.push({ type: 'freed' });
          this.radio('Dispatch: the suspect is loose again! Their crew broke the arrest.');
        }
      }
      if (this.mirror) continue;
      for (const o of this.units) {
        if (o === u || !o.active || o.id < u.id) continue;
        collideCars(us, o.car.s);
      }
    }
    for (const u of this.units) {
      // dents: every hard knock adds a little (sent to guests; they don't add their own)
      if (!this.mirror) for (const im of u.car.s.impacts) if (im.strength > 2) u.damage = Math.min(1, u.damage + (im.strength - 2) * POLICE.damagePerHit);
      u.car.s.impacts.length = 0;
    }
  }

  addHeat(k: number): void {
    if (this.mirror) this.heatReport += k;
    else this.heat = Math.min(5.99, this.heat + k);
  }

  // ── Obstacles: work zones, roadblocks, spike strips ──
  private newObstacle(kind: ObstacleKind, group: Obstacle['group'], x: number, z: number, ax: number, az: number, hl: number, hd: number, life: number): Obstacle {
    const solid = kind === 'jersey' || kind === 'blockCar';
    const o: Obstacle = { id: this.obstacleId++, kind, group, x, z, ax, az, hl, hd, solid, broken: false, vx: 0, vz: 0, brokenAt: 0, life };
    this.obstacles.push(o);
    return o;
  }

  private buildZones(): void {
    for (let i = this.obstacles.length - 1; i >= 0; i--) if (this.obstacles[i].group === 'zone') this.obstacles.splice(i, 1);
    for (const z of this.world.workZones) {
      for (const p of z.pieces) {
        const ax = Math.sin(p.yaw);
        const az = Math.cos(p.yaw);
        if (p.kind === 'cone') this.newObstacle('cone', 'zone', p.x, p.z, ax, az, 0.22, 0.22, 1e9);
        else if (p.kind === 'water') this.newObstacle('water', 'zone', p.x, p.z, ax, az, 0.95, 0.3, 1e9);
        else this.newObstacle('saw', 'zone', p.x, p.z, ax, az, 0.9, 0.25, 1e9);
      }
    }
    this.rebuildPseudo();
  }

  /** Two cruisers and concrete barriers across the circuit, with one gap. */
  /**
   * 5D.2: a place for a roadblock at least `from` metres up the road: straight enough, with
   * `roadblockSight` metres of road before it in clear view (no crest, no blind bend in the way),
   * and never in a covered gallery, on a bridge or in a sakura tunnel. -1 if none in reach.
   */
  roadblockSite(from: number, reach = 420): number {
    const W = this.world;
    const S = W.samples;
    const N = S.length;
    const sp = 2; // m between samples
    const sight = POLICE.roadblockSight;
    const back = Math.round(sight / sp);
    const lapKm = W.trackLength / 1000;
    for (let d = 0; d <= reach * this.scale; d += 8) {
      const i = (from + Math.round(d / sp)) % N;
      if (Math.abs(S[i].curv) > 1 / 170 || this.inSpan(i, 20)) continue;
      if (W.field) {
        const km = ((((i - W.startIndex) % N) + N) % N) * sp / 1000;
        if (SAKURA_TUNNELS.some((t) => km > t.from - 0.06 && km < t.to + 0.06) || km > lapKm - 0.05 || km < 0.05) continue;
      }
      // the approach: gentle bends only, and the road surface never rises above the line of sight
      let ok = true;
      const eye = S[(i - back + N) % N];
      for (let k = back; k > 0 && ok; k -= 3) {
        const q = S[(i - k + N) % N];
        if (Math.abs(q.curv) > 1 / 95) ok = false;
        const u = (back - k) / back;
        const lineY = eye.y + 1.2 + (S[i].y + 1.0 - eye.y - 1.2) * u;
        if (q.y > lineY + 0.05) ok = false;
      }
      // and the far ends of the approach can see each other across the ground
      if (ok && this.blocked(eye.x, eye.z, S[i].x, S[i].z)) ok = false;
      if (ok) return i;
    }
    return -1;
  }

  /**
   * 5D.2: the roadblock: two SWAT vans parked nose to nose at an angle across the road, lights
   * going, with a wooden barricade in the gap between their noses. The vans and the concrete
   * beyond them stop a car dead; the barricade smashes: the way through. At Heat 4+ a spike strip
   * lies across the approach to the gap.
   */
  placeRoadblock(target: RaceCar, ahead?: number): boolean {
    const S = this.world.samples;
    const N = S.length;
    const d = ahead ?? (POLICE.roadblockAhead[0] + this.rand() * (POLICE.roadblockAhead[1] - POLICE.roadblockAhead[0])) * this.scale;
    const i = this.roadblockSite((target.trackIndex + Math.round(d / 2)) % N);
    if (i < 0) return false;
    const p = S[i];
    const hw = this.world.halfWidth;
    const reach = hw + 1.4 + 4.5 + 4; // across the run-off and onto the grass
    const lvl = this.level;
    const gapW = lvl >= 5 ? 5.0 : 5.6;
    // the gap where the target is heading, more or less
    const gapC = clamp(target.trackOffset * 0.6 + (this.rand() - 0.5) * 2.5, -Math.max(0, hw - gapW / 2 - 3.6), Math.max(0, hw - gapW / 2 - 3.6));
    const gapL = gapC - gapW / 2;
    const gapR = gapC + gapW / 2;
    const at = (o: number, f = 0) => [p.x + p.nx * o + p.tx * f, p.z + p.nz * o + p.tz * f] as const;
    // the vans: 6.4 m long, each turned 35° from straight across the road, its nose at the gap
    const VL = 3.2;
    const ang = (35 * Math.PI) / 180;
    for (const side of [-1, 1]) {
      // long axis: across the road (away from the gap), swung back towards the oncoming cars
      const ux = p.nx * side * Math.cos(ang) - p.tx * Math.sin(ang);
      const uz = p.nz * side * Math.cos(ang) - p.tz * Math.sin(ang);
      // (the nose's corners reach about 0.7 m in towards the gap at this angle)
      const edge = side < 0 ? gapL - 0.7 : gapR + 0.7;
      // the nose sits at the gap's edge; the van's centre is half its length back along the axis
      const nx = p.x + p.nx * edge;
      const nz = p.z + p.nz * edge;
      const cx = nx + ux * VL;
      const cz = nz + uz * VL;
      // its axis points from the centre to the nose (the renderer faces the van that way)
      this.newObstacle('blockCar', 'roadblock', cx, cz, -ux, -uz, VL, 1.15, POLICE.roadblockLife);
    }
    // concrete out to the edges beyond the vans' tails
    const tail = VL * 2 * Math.cos(ang) + 1.1;
    for (const [a, b] of [[-reach, gapL - tail], [gapR + tail, reach]]) {
      for (let o = a; o < b - 0.3; ) {
        const len = Math.min(3, b - o);
        const [x, z] = at(o + len / 2, -VL * 2 * Math.sin(ang) * 0.5);
        this.newObstacle('jersey', 'roadblock', x, z, p.nx, p.nz, len / 2, 0.32, POLICE.roadblockLife);
        o += len + 0.04;
      }
    }
    // the barricade: as many 2 m sections as fill the gap
    const n = Math.max(2, Math.round(gapW / 2));
    const w = gapW / n;
    for (let k = 0; k < n; k++) {
      const [x, z] = at(gapL + w * (k + 0.5), 0.3);
      this.newObstacle('barricade', 'roadblock', x, z, p.nx, p.nz, w / 2, 0.45, POLICE.roadblockLife);
    }
    // 5D.2: Heat 4+: spikes across the approach to the gap
    if (lvl >= 4) {
      const back = POLICE.comboSpikeBack[0] + this.rand() * (POLICE.comboSpikeBack[1] - POLICE.comboSpikeBack[0]);
      const q = S[(i - Math.round(back / 2) + N) % N];
      const off = clamp(gapC, -(hw - POLICE.spikeLength / 2), hw - POLICE.spikeLength / 2);
      this.newObstacle('spikes', 'spikes', q.x + q.nx * off, q.z + q.nz * off, q.nx, q.nz, POLICE.spikeLength / 2, 0.3, POLICE.roadblockLife);
    }
    this.rebuildPseudo();
    return true;
  }

  placeSpikes(target: RaceCar, ahead?: number): void {
    const S = this.world.samples;
    const N = S.length;
    const d = ahead ?? POLICE.spikeAhead[0] + this.rand() * (POLICE.spikeAhead[1] - POLICE.spikeAhead[0]);
    const i = (target.trackIndex + Math.round(d / 2)) % N;
    const p = S[i];
    const off = clamp(target.trackOffset + (this.rand() - 0.5) * 3, -(this.world.halfWidth - POLICE.spikeLength / 2), this.world.halfWidth - POLICE.spikeLength / 2);
    this.newObstacle('spikes', 'spikes', p.x + p.nx * off, p.z + p.nz * off, p.nx, p.nz, POLICE.spikeLength / 2, 0.3, POLICE.spikeLife);
  }

  private updateObstacles(dt: number): void {
    const race = this.race;
    let changed = false;
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      o.life -= dt;
      if (o.life <= 0 && !this.mirror) {
        this.obstacles.splice(i, 1);
        changed = true;
        continue;
      }
      if (o.broken) {
        // debris slides to a stop
        o.x += o.vx * dt;
        o.z += o.vz * dt;
        const k = Math.max(0, 1 - dt * 3);
        o.vx *= k;
        o.vz *= k;
        continue;
      }
      // cars against this obstacle
      for (const c of race.cars) {
        if (c.gone) continue;
        if (this.collideObstacle(o, c, c.isPlayer, c.remote)) changed = true;
        if (o.broken) break;
      }
      if (o.broken || o.group === 'roadblock' || o.group === 'spikes') continue;
      for (const u of this.units) if (u.active && !this.mirror && this.collideObstacle(o, u.car, false, false)) changed = true;
    }
    // a roadblock is cleared away once the field has gone past it
    if (!this.mirror) {
      const humans = this.humans();
      for (let i = this.obstacles.length - 1; i >= 0; i--) {
        const o = this.obstacles[i];
        if (o.group !== 'roadblock' || o.life > POLICE.roadblockLife - 6) continue;
        const hit = this.world.nearestTrack(o.x, o.z);
        if (!hit) continue;
        const L = this.world.trackLength;
        const passed = humans.every((h) => {
          let g = h.trackS - hit.s;
          if (g < -L / 2) g += L;
          if (g > L / 2) g -= L;
          return g > 90;
        });
        if (passed) o.life = Math.min(o.life, 0.01);
      }
    }
    if (changed) this.rebuildPseudo();
  }

  /** Returns true if the obstacle broke. */
  private collideObstacle(o: Obstacle, c: RaceCar, mine: boolean, remote: boolean): boolean {
    const s = c.s;
    if (Math.abs(s.x - o.x) > o.hl + 4 || Math.abs(s.z - o.z) > o.hl + 4) return false;
    const bx = -o.az; // across the long axis
    const bz = o.ax;
    for (let k = 0; k < V.bodyCircleOffsets.length; k++) {
      const off = V.bodyCircleOffsets[k];
      const cx = s.x + Math.sin(s.yaw) * off;
      const cz = s.z + Math.cos(s.yaw) * off;
      const rx = cx - o.x;
      const rz = cz - o.z;
      const u = clamp(rx * o.ax + rz * o.az, -o.hl, o.hl);
      const w = clamp(rx * bx + rz * bz, -o.hd, o.hd);
      const qx = o.x + o.ax * u + bx * w;
      const qz = o.z + o.az * u + bz * w;
      let nx = cx - qx;
      let nz = cz - qz;
      const d = Math.hypot(nx, nz);
      const r = V.bodyRadius * (o.kind === 'spikes' ? 0.9 : 1);
      if (d >= r) continue;
      if (d > 1e-6) {
        nx /= d;
        nz /= d;
      } else {
        const sd = rx * bx + rz * bz >= 0 ? 1 : -1;
        nx = bx * sd;
        nz = bz * sd;
      }
      if (o.kind === 'spikes') {
        const key = `${o.id}:${c.netId || c.id}`;
        if (!this.spiked.has(key) && !remote) {
          this.spiked.add(key);
          // 6D: tyres recover after a while (Air One's strips used to flatten them to the end of the lap)
          s.puncture = Math.max(s.puncture, o.lapLong ? POLICE.heliPunctureTime : POLICE.punctureTime);
          this.events.push({ type: 'spiked', mine });
          if (mine) this.radio('Dispatch: they hit the spikes! Tyres are shredded, move in.');
        }
        return false;
      }
      const vn = s.vx * nx + s.vz * nz;
      const impact = -vn;
      if (!o.solid && (impact > POLICE.breakSpeed || o.kind === 'cone')) {
        // smashed: the piece flies off, the car loses a little speed
        o.broken = true;
        o.brokenAt = this.time;
        o.vx = s.vx * (o.kind === 'cone' ? 0.9 : 0.6) + nx * -2;
        o.vz = s.vz * (o.kind === 'cone' ? 0.9 : 0.6) + nz * -2;
        if (!remote) {
          const slow = o.kind === 'cone' ? 0.995 : o.kind === 'saw' ? 0.96 : o.kind === 'barricade' ? POLICE.barricadeSlow : 0.92;
          s.vx *= slow;
          s.vz *= slow;
          // 5D.2: smashing the roadblock's barricade is a real knock (the camera, the pad and the sound feel it)
          if (o.kind === 'barricade') s.impacts.push({ x: qx, y: s.y + 0.5, z: qz, nx, nz, strength: POLICE.barricadeHit + impact * 0.08 });
        }
        // the rest of a barricade goes with it: one section smashed takes the one beside it
        if (o.kind === 'barricade') for (const q of this.obstacles) if (q !== o && q.kind === 'barricade' && !q.broken && Math.hypot(q.x - o.x, q.z - o.z) < o.hl * 2 + 0.6) {
          q.broken = true;
          q.brokenAt = this.time;
          q.vx = s.vx * 0.45 + (q.x - o.x) * 2;
          q.vz = s.vz * 0.45 + (q.z - o.z) * 2;
        }
        this.events.push({ type: 'smash', kind: o.kind, mine });
        if (mine && o.kind !== 'cone') this.addHeat(POLICE.heatBarrier);
        // (5D.2: smashing through the barricade is the way through: it still earns the bounty)
        if (mine && o.group === 'roadblock' && o.kind !== 'barricade') this.hitBlockT = 3;
        return true;
      }
      if (remote) return false;
      if (mine && o.group === 'roadblock') this.hitBlockT = 3;
      // solid (or a slow nudge): push out and bounce
      const pen = r - d;
      s.x += nx * pen;
      s.z += nz * pen;
      if (vn < 0) {
        // (5D.2: a parked van is a dead stop: little bounce, and you don't slide along it)
        const van = o.kind === 'blockCar';
        const e = van ? 0.1 : o.solid ? 0.25 : 0.1;
        s.vx -= (1 + e) * vn * nx;
        s.vz -= (1 + e) * vn * nz;
        // scrub some speed along the barrier
        const tx = -nz;
        const tz = nx;
        const vt = s.vx * tx + s.vz * tz;
        const scrub = van ? Math.min(0.85, 0.3 + impact * 0.04) : 0.18;
        s.vx -= tx * vt * scrub;
        s.vz -= tz * vt * scrub;
        if (impact > 1) s.impacts.push({ x: qx, y: s.y + 0.4, z: qz, nx, nz, strength: impact * (o.solid ? 1 : 0.5) });
      }
    }
    return false;
  }

  // ── Speed traps ──
  private traps(dt: number): void {
    const me = this.race.player;
    const N = this.world.samples.length;
    for (let k = 0; k < this.trapCool.length; k++) this.trapCool[k] = Math.max(0, this.trapCool[k] - dt);
    if (!this.trapsLive) return;
    // only the local player is measured here; each player reports their own flashes
    const prev = this.lastIndex.get(me) ?? me.trackIndex;
    this.lastIndex.set(me, me.trackIndex);
    this.world.speedTraps.forEach((t, k) => {
      const a = (t.index - prev + N) % N;
      const b = (me.trackIndex - prev + N) % N;
      if (b > 0 && b < 40 && a > 0 && a <= b && Math.abs(me.trackOffset) < this.world.halfWidth + 6 && this.trapCool[k] <= 0) {
        this.trapCool[k] = POLICE.trapCooldown;
        if (me.s.speed > POLICE.trapLimit && this.bustedT <= 0) {
          this.events.push({ type: 'trap', speed: me.s.speed, mine: true });
          this.addHeat(POLICE.heatTrap);
          if (this.joined) this.radio(`Speed camera flashed the suspect at ${Math.round(me.s.speed * 3.6)}.`);
        }
      }
    });
  }

  // ── Air One (4E) and helicopter punctures ──
  private punctLap = new Map<RaceCar, { lap: number; t: number }>();
  /** 4F.1: the car Air One is following. It sticks with it: a real crew doesn't swap suspects every few seconds. */
  private airTarget: RaceCar | null = null;
  private airSwitchT = 0;
  private stepAir(dt: number): void {
    let target: RaceCar | null = null;
    if (!this.mirror) {
      const humans = this.humans().filter((h) => !h.finished);
      const chased = this.units.find((u) => u.active && u.target && humans.includes(u.target))?.target ?? null;
      const want = chased ?? (humans.length ? humans.reduce((a, b) => (this.race.distanceOf(b) > this.race.distanceOf(a) ? b : a)) : null);
      const cur = this.airTarget && humans.includes(this.airTarget) ? this.airTarget : null;
      if (!cur || !this.air.heli.active) {
        this.airTarget = want;
        this.airSwitchT = 0;
      } else if (want !== cur) {
        // move to the other car only after the ground units have been on it a good while,
        // or once Air One has lost sight of its own
        this.airSwitchT += dt * (this.air.heli.seesTarget ? 1 : 3);
        if (this.airSwitchT > 20) {
          this.airTarget = want;
          this.airSwitchT = 0;
        }
      } else this.airSwitchT = Math.max(0, this.airSwitchT - dt);
      target = this.airTarget;
    }
    this.air.step(dt, this.level, this.cooldown, this.joined, target);
    // a flat from a helicopter spike strip lasts until the end of the lap
    for (const [c, p] of this.punctLap) {
      p.t += dt;
      if (c.s.puncture <= 0) this.punctLap.delete(c);
      else if (c.lap.laps > p.lap && p.t >= POLICE.heliSpikeMin) {
        c.s.puncture = 0;
        this.punctLap.delete(c);
      }
    }
  }

  /** Race calls this for each AI rival after it has decided its inputs. */
  aiReact(c: RaceCar): void {
    this.air.react(c);
    // and they steer round a helicopter spike strip they can see
    const s = c.s;
    const fx = Math.sin(s.yaw);
    const fz = Math.cos(s.yaw);
    for (const o of this.obstacles) {
      if (!o.lapLong) continue;
      const rx = o.x - s.x;
      const rz = o.z - s.z;
      const along = rx * fx + rz * fz;
      const lat = rx * fz - rz * fx;
      const r = o.hl + 1.4;
      if (along > 0 && along < 55 && Math.abs(lat) < r) c.input.steer = clamp(c.input.steer - Math.sign(lat || 1) * (1 - Math.abs(lat) / r) * 0.9, -1, 1);
    }
  }

  // ── Line of sight, Busted and Evade for the local player ──
  private blocked(ax: number, az: number, bx: number, bz: number): boolean {
    const segs = this.world.segments;
    const far = Math.hypot(bx - ax, bz - az);
    // 5A: on a mountain, the hill between two legs of the road hides you
    const F = this.world.field;
    if (F && far > 30) {
      const ay = this.world.heightAt(ax, az) + 1.2;
      const by = this.world.heightAt(bx, bz) + 1.0;
      const n = Math.min(24, Math.ceil(far / 8));
      for (let k = 1; k < n; k++) {
        const u = k / n;
        if (F.at(ax + (bx - ax) * u, az + (bz - az) * u) > ay + (by - ay) * u + 0.4) return true;
      }
    }
    for (let i = 0; i < segs.length; i++) {
      const sg = segs[i];
      const top = Math.max(sg.top1, sg.top2);
      if (top < 0.9 || (top < 2 && far < 60)) continue; // trackside barriers only hide you from further away
      // proper segment intersection
      const d1x = bx - ax;
      const d1z = bz - az;
      const d2x = sg.x2 - sg.x1;
      const d2z = sg.z2 - sg.z1;
      const den = d1x * d2z - d1z * d2x;
      if (Math.abs(den) < 1e-9) continue;
      const ex = sg.x1 - ax;
      const ez = sg.z1 - az;
      const t = (ex * d2z - ez * d2x) / den;
      const u = (ex * d1z - ez * d1x) / den;
      if (t > 0.02 && t < 0.98 && u >= 0 && u <= 1) return true;
    }
    return false;
  }

  private meters(dt: number): void {
    const me = this.race.player;
    const s = me.s;
    // sight checks five times a second
    this.seeT -= dt;
    if (this.seeT <= 0) {
      this.seeT = 0.2;
      for (const u of this.units) {
        if (!u.active) {
          u.sees = false;
          continue;
        }
        const t = u.target ?? me;
        const d = Math.hypot(t.s.x - u.car.s.x, t.s.z - u.car.s.z);
        u.sees = this.cooldown <= 0 && (d < 30 || (d < POLICE.sightRange && !this.blocked(u.car.s.x, u.car.s.z, t.s.x, t.s.z)));
      }
    }
    if (!this.joined || me.finished) {
      this.bust = Math.max(0, this.bust - dt);
      this.evade = Math.max(0, this.evade - dt);
      return;
    }
    // ── Busted ──
    if (this.bustedT > 0) {
      this.bustedT -= dt;
      s.vx *= Math.max(0, 1 - dt * 4);
      s.vz *= Math.max(0, 1 - dt * 4);
      if (this.bustedT <= 0) this.rollingRestart();
      return;
    }
    let close: PoliceUnit | null = null;
    let cd = 1e9;
    for (const u of this.units) {
      if (!u.active) continue;
      const d = Math.hypot(u.car.s.x - s.x, u.car.s.z - s.z);
      if (d < cd) {
        cd = d;
        close = u;
      }
    }
    const pinned = this.cooldown <= 0 && s.speed < POLICE.bustSpeed && cd < POLICE.bustRange && me.s.ghost <= 0;
    this.bust = clamp(this.bust + (pinned ? POLICE.bustFill : -POLICE.bustDrain) * dt, 0, 1);
    if (this.bust >= 1) {
      this.bust = 0;
      this.bustedT = POLICE.bustPenalty;
      this.arresting = close;
      const fine = POLICE.bustFine * this.level;
      // 4F: a bust costs a quarter of the bounty you'd built up
      const lost = Math.round(this.bounty * POLICE.bustBountyLoss);
      this.bounty -= lost;
      this.events.push({ type: 'busted', fine, lost });
      this.radio('Dispatch: suspect in custody. Nice work, all units.');
      this.evade = 0;
      this.boxedFor = 0;
      return;
    }
    // ── Evade ──
    const seen = this.units.some((u) => u.active && u.sees && (u.target === me || !u.target)) || (this.heli.active && this.heli.sees);
    this.bountyChecks(dt, seen);
    if (this.cooldown > 0) {
      this.evade = 0;
      this.hot = false;
      this.searching = false;
      return;
    }
    if (seen) this.hot = true;
    if (!this.hot) {
      this.evade = 0; // still searching for you: nothing to evade yet
      this.searching = false;
      return;
    }
    // 4F: the search: they last saw you here, and widen the search the longer they look
    if (seen) {
      this.lastSeenX = s.x;
      this.lastSeenZ = s.z;
      this.searchR = 0;
      this.searching = false;
    } else {
      if (!this.searching) this.searchR = POLICE.searchStart * this.scale;
      this.searching = true;
      this.searchR = Math.min(POLICE.searchMax * this.scale, this.searchR + POLICE.searchGrow * this.scale * dt);
    }
    this.hiding = this.hideSpots.some((h) => Math.hypot(s.x - h.x, s.z - h.z) < h.r);
    const outside = this.searching && Math.hypot(s.x - this.lastSeenX, s.z - this.lastSeenZ) > this.searchR;
    const fill = POLICE.evadeFill * (1 + (outside ? POLICE.evadeOutside : 0) + (this.hiding && !seen ? POLICE.evadeHiding : 0));
    const anyOut = this.units.some((u) => u.active);
    this.evade = clamp(this.evade + (seen || !anyOut ? -POLICE.evadeDrain : fill) * dt, 0, 1);
    if (this.evade >= 1) {
      this.evade = 0;
      const bounty = POLICE.evadeBounty * this.level;
      this.bounty += bounty;
      this.bountyLog.set('Evaded', (this.bountyLog.get('Evaded') ?? 0) + bounty);
      this.events.push({ type: 'evaded', bounty });
      this.radio("We've lost them. All units, fall back and search.");
      if (!this.mirror) {
        this.heat = Math.max(1, Math.floor(this.heat) - 1 + 0.2);
        this.cooldown = POLICE.evadeCooldown;
        this.air.breakOff();
      }
      this.hot = false;
      this.searching = false;
    }
  }

  /** 4F: bounty for the local player (both on the host and on guests) */
  private award(amount: number, why: string): void {
    amount = Math.round(amount);
    if (amount <= 0) return;
    this.bounty += amount;
    const key = why || 'Time in the chase';
    this.bountyLog.set(key, (this.bountyLog.get(key) ?? 0) + amount);
    this.events.push({ type: 'bounty', amount, why });
  }

  private bountyChecks(dt: number, seen: boolean): void {
    const me = this.race.player;
    const s = me.s;
    const lvl = this.level;
    // time in the chase: a steady trickle while they're on you
    if (seen && this.cooldown <= 0) {
      this.bountyAcc += dt * POLICE.bountyPerSecond * lvl;
      if (this.bountyAcc >= 100) {
        this.award(this.bountyAcc, '');
        this.bountyAcc = 0;
      }
    }
    // broke out of a box
    if (this.boxedIn(me)) this.boxedFor += dt;
    else {
      if (this.boxedFor > 1.2 && s.speed > 22) this.award(POLICE.bountyBox, 'Broke out of the box');
      if (this.boxedFor > 0 && s.speed > 22) this.boxedFor = 0;
      else if (this.boxedFor > 0) this.boxedFor = Math.max(0, this.boxedFor - dt * 0.5);
    }
    // through a roadblock's gap, past a spike strip without a flat
    this.hitBlockT = Math.max(0, this.hitBlockT - dt);
    const L = this.world.trackLength;
    for (const o of this.obstacles) {
      if ((o.kind !== 'blockCar' && o.kind !== 'spikes') || this.passedObs.has(o.id)) continue;
      let at = this.obsS.get(o.id);
      if (!at) {
        const hit = this.world.nearestTrack(o.x, o.z);
        if (!hit) continue;
        at = { s: hit.s, offset: hit.offset };
        this.obsS.set(o.id, at);
      }
      let g = me.trackS - at.s;
      if (g > L / 2) g -= L;
      if (g < -L / 2) g += L;
      if (g < 0 || g > 25) continue;
      // just went past it
      this.passedObs.add(o.id);
      if (o.kind === 'blockCar') {
        // count each roadblock once (its two cruisers share it)
        for (const q of this.obstacles) if (q.kind === 'blockCar' && Math.hypot(q.x - o.x, q.z - o.z) < 16) this.passedObs.add(q.id);
        if (this.hitBlockT <= 0 && s.speed > 12 && this.bustedT <= 0) this.award(POLICE.bountyGap * Math.max(1, lvl - 2), 'Through a roadblock');
      } else if (!this.spiked.has(`${o.id}:${me.netId || me.id}`) && Math.abs(me.trackOffset - at.offset) < 7) this.award(POLICE.bountySpikes, 'Dodged spikes');
    }
    // hid from the helicopter
    this.hiddenAwardT = Math.max(0, this.hiddenAwardT - dt);
    const h = this.heli;
    if (h.active && h.mode === 'chase') {
      if (this.heliSaw && !h.sees && this.hiddenAwardT <= 0 && !this.units.some((u) => u.active && u.sees && u.target === me)) {
        this.award(POLICE.bountyHide, 'Hid from Air One');
        this.hiddenAwardT = 25;
      }
      this.heliSaw = h.sees;
    } else this.heliSaw = false;
  }

  /** a shock charge went off near the local player without hitting them */
  private nearMissCharge(x: number, z: number): void {
    const s = this.race.player.s;
    if (Math.hypot(s.x - x, s.z - z) < 14) this.award(POLICE.bountyCharge, 'Dodged a shock charge');
  }

  /** Busted penalty served: back in behind the whole field, rolling. */
  private rollingRestart(): void {
    const race = this.race;
    const me = race.player;
    // the back of the field: the racer furthest behind on the lap, then 50 m further back
    let last: RaceCar | null = null;
    for (const c of race.cars) {
      if (c === me || c.gone || c.finished) continue;
      if (!last || race.distanceOf(c) < race.distanceOf(last)) last = c;
    }
    const ref = last ?? me;
    const N = this.world.samples.length;
    const back = last ? 25 : 0;
    me.trackIndex = (ref.trackIndex - back + N) % N;
    race.rejoin(me);
    me.s.ghost = 3;
    this.arresting = null;
    this.bust = 0;
    // police regroup behind you
    if (!this.mirror) {
      this.heat = Math.max(1, Math.floor(this.heat) - 1 + 0.1);
      for (const u of this.units) if (u.active) this.park(u), (u.respawnIn = 2 + u.id * 0.6);
    }
    this.events.push({ type: 'restart' });
  }

  // ── Pursuit breakers ──
  private breakers(dt: number): void {
    const world = this.world;
    const N = world.samples.length;
    if (!this.breakerDown.length) this.breakerDown = world.breakers.map(() => -1);
    for (let k = this.breakerFall.length - 1; k >= 0; k--) {
      const f = this.breakerFall[k];
      f.t -= dt;
      if (f.t <= 0) this.breakerFall.splice(k, 1);
    }
    if (!this.joined) return;
    world.breakers.forEach((b, k) => {
      if (this.breakerDown[k] >= 0) return;
      for (const h of this.humans()) {
        const rel = (h.trackIndex - b.index + N) % N;
        if (rel > 8 || Math.abs(h.trackOffset) > world.halfWidth + 6) continue; // not passing it right now
        // only worth bringing down with police on your tail
        const chasers = this.units.filter((u) => u.active && this.trackGap(u.car, h) > 0 && this.trackGap(u.car, h) < 110);
        if (!chasers.length) continue;
        this.breakerDown[k] = Math.floor(this.leadLaps());
        let wrecked = 0;
        for (const u of this.units) {
          if (!u.active) continue;
          const g = (b.index - u.car.trackIndex + N) % N;
          // anyone at the structure, or about to arrive within the next couple of seconds
          if (g * 2 < POLICE.breakerRadius + u.car.s.speed * 1.6 || (N - g) * 2 < 8) {
            this.park(u);
            u.respawnIn = POLICE.respawnDelay;
            wrecked++;
            this.events.push({ type: 'wrecked', unit: u.id });
          }
        }
        const bounty = POLICE.breakerBounty * Math.max(1, wrecked);
        this.events.push({ type: 'breaker', index: k, wrecked, bounty });
        if (h === this.race.player) {
          this.bounty += bounty;
          this.bountyLog.set('Pursuit breakers', (this.bountyLog.get('Pursuit breakers') ?? 0) + bounty);
        }
        this.radio(wrecked ? `Units down at the ${b.kind === 'scaffold' ? 'scaffolding' : b.kind === 'containers' ? 'container stack' : 'timing tower'}! We need recovery out here.` : 'Dispatch: debris on the circuit, watch yourselves.');
        this.breakerFall.push({ index: b.index, t: 4 });
        if (!this.mirror) this.heat = Math.min(5.99, this.heat + 0.15);
        break;
      }
    });
    // units that drive into a fresh collapse are wrecked too
    for (const f of this.breakerFall) {
      for (const u of this.units) {
        if (!u.active) continue;
        const g = Math.abs(((u.car.trackIndex - f.index + N + N / 2) % N) - N / 2);
        if (g < 6) {
          this.park(u);
          u.respawnIn = POLICE.respawnDelay;
          this.events.push({ type: 'wrecked', unit: u.id });
        }
      }
    }
  }

  // ── Online: the host's view of police, packed small ──
  pack(packCar: (s: RaceCar['s']) => NetCar): unknown {
    const units = this.units.map((u) => (u.active ? packCar(u.car.s) : 0));
    // 5D.2: the kinds by index (the saw horses were missing from this list, so guests never saw
    // them); and whether each piece is broken, with its debris velocity: the host decides
    const obs = this.obstacles.filter((o) => o.group !== 'zone').map((o) => [NET_KINDS.indexOf(o.kind), Math.round(o.x * 10) / 10, Math.round(o.z * 10) / 10, Math.round(o.ax * 1000) / 1000, Math.round(o.az * 1000) / 1000, Math.round(o.hl * 100) / 100, o.id, o.lapLong ? 1 : 0, o.broken ? 1 : 0, Math.round(o.vx * 10) / 10, Math.round(o.vz * 10) / 10]);
    let zoneBroken = '';
    for (const o of this.obstacles) if (o.group === 'zone') zoneBroken += o.broken ? '1' : '0';
    const air = this.air.pack();
    return {
      h: Math.round(this.heat * 100) / 100,
      j: this.joined ? 1 : 0,
      t: this.trapsLive ? 1 : 0,
      c: Math.round(this.cooldown * 10) / 10,
      u: units,
      dm: this.units.map((u) => Math.round(u.damage * 10)),
      o: obs,
      z: zoneBroken,
      zl: this.zoneLap,
      b: this.breakerDown,
      x: air.x,
      ad: air.d,
    };
  }

  /** Guests: take the host's police state (untrusted input: checked as it is read). */
  unpack(d: unknown, clock: number, validNetCar: (a: unknown) => a is NetCar): void {
    if (typeof d !== 'object' || d === null) return;
    const o = d as Record<string, unknown>;
    const num = (v: unknown, lo: number, hi: number, dflt: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : dflt);
    this.heat = num(o.h, 0, 5.99, this.heat);
    const joined = o.j === 1;
    if (joined && !this.joined) this.events.push({ type: 'join' });
    this.joined = joined;
    const traps = o.t === 1;
    if (traps && !this.trapsLive) this.events.push({ type: 'zones' });
    this.trapsLive = this.zonesLive = traps;
    this.cooldown = num(o.c, 0, 60, 0);
    const lvl = this.level;
    if (lvl > this.lastLevel && this.lastLevel > 0) this.events.push({ type: 'heat', level: lvl });
    this.lastLevel = lvl;
    if (Array.isArray(o.u)) {
      o.u.slice(0, this.units.length).forEach((st, i) => {
        const u = this.units[i];
        if (validNetCar(st)) {
          if (!u.active) {
            u.active = true;
            u.car.gone = false;
            u.car.s.x = st[0];
            u.car.s.z = st[2];
            u.car.s.yaw = st[3];
          }
          u.car.remote = true;
          if (u.car.net !== st) {
            u.car.net = st;
            u.car.netTime = clock;
          }
        } else if (u.active) this.park(u);
      });
    }
    if (Array.isArray(o.dm)) o.dm.slice(0, this.units.length).forEach((v, i) => (this.units[i].damage = num(v, 0, 10, 0) / 10));
    // work zones follow the host's lap; pieces broken on the host are broken here too
    const zl = num(o.zl, -1, 999, -1);
    if (this.trapsLive && zl !== this.zoneLap) {
      this.zoneLap = zl;
      this.buildZones();
    }
    if (typeof o.z === 'string') {
      let k = 0;
      for (const ob of this.obstacles) {
        if (ob.group !== 'zone') continue;
        if (o.z[k] === '1' && !ob.broken) {
          ob.broken = true;
          ob.brokenAt = this.time;
        }
        k++;
      }
    }
    // roadblocks and spikes: replace with the host's list
    if (Array.isArray(o.o)) {
      const keep = new Set<number>();
      for (const e of o.o.slice(0, 40)) {
        if (!Array.isArray(e) || e.length < 7 || e.some((v) => typeof v !== 'number' || !Number.isFinite(v))) continue;
        const [ki, x, z, ax, az, hl, id] = e as number[];
        const kind = NET_KINDS[ki];
        if (!kind || Math.abs(x) > 6000 || Math.abs(z) > 6000) continue;
        const nid = 100000 + id;
        keep.add(nid);
        const have = this.obstacles.find((ob) => ob.id === nid);
        if (have) {
          // the host broke it: break it here too (unless it already broke here)
          if (e.length > 10 && e[8] === 1 && !have.broken) {
            have.broken = true;
            have.brokenAt = this.time;
            have.vx = clamp(e[9], -90, 90);
            have.vz = clamp(e[10], -90, 90);
            this.rebuildPseudo();
          }
          continue;
        }
        const ob = this.newObstacle(kind, kind === 'spikes' ? 'spikes' : 'roadblock', x, z, ax, az, clamp(hl, 0.1, 6), kind === 'blockCar' ? 1.15 : kind === 'spikes' ? 0.3 : kind === 'saw' ? 0.25 : kind === 'barricade' ? 0.45 : 0.32, 1e9);
        if (e.length > 10 && e[8] === 1) {
          ob.broken = true;
          ob.brokenAt = this.time - 5;
        }
        ob.id = nid;
        if (e.length > 7 && e[7] === 1) ob.lapLong = true;
        this.obstacleId--;
        if (kind === 'blockCar' && !this.obstacles.some((q) => q.kind === 'blockCar' && q.id !== nid)) this.roadblockNew = true;
      }
      for (let i = this.obstacles.length - 1; i >= 0; i--) {
        const ob = this.obstacles[i];
        if (ob.group !== 'zone' && !keep.has(ob.id)) this.obstacles.splice(i, 1);
      }
      this.rebuildPseudo();
      if (this.roadblockNew && this.obstacles.filter((q) => q.kind === 'blockCar').length >= 2) {
        this.roadblockNew = false;
        this.events.push({ type: 'roadblock', gap: this.roadblockGap()?.side });
      }
    }
    if (Array.isArray(o.b)) this.breakerDown = o.b.slice(0, 3).map((v) => num(v, -1, 999, -1));
    this.air.unpack(o.x, o.ad);
  }

  /** Back to the start of a race (restart). */
  reset(): void {
    for (const u of this.units) this.park(u), (u.respawnIn = 0), (u.aggro = null), (u.aggroT = 0);
    this.airTarget = null;
    this.airSwitchT = 0;
    this.obstacles.length = 0;
    this.pseudo.length = 0;
    this.heat = 0;
    this.joined = this.trapsLive = this.zonesLive = false;
    this.bust = this.evade = this.bustedT = this.cooldown = 0;
    this.hot = false;
    this.zoneLap = -1;
    this.lastLevel = 0;
    this.chaseTime = 0;
    this.air.reset();
    this.punctLap.clear();
    this.bounty = 0;
    this.bountyLog.clear();
    this.bountyAcc = 0;
    this.boxedFor = 0;
    this.passedObs.clear();
    this.obsS.clear();
    this.searching = false;
    this.hiding = false;
    this.searchR = 0;
    this.spiked.clear();
    this.lastIndex.clear();
    this.breakerDown = this.world.breakers.map(() => -1);
    this.breakerFall.length = 0;
    this.events.length = 0;
    this.heatReport = 0;
  }
}
