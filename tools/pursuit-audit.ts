// 5D.2: a pursuit race on each map, with a robot in the player's seat, logging what the police do.
// Run:  npx esbuild tools/pursuit-audit.ts --bundle --platform=node --outfile=dist/pursuit-audit.cjs --log-level=warning --loader:.bin=binary --loader:.webp=dataurl && node dist/pursuit-audit.cjs
import { AI, PHYSICS_DT as DT } from '../src/config';
import { AIDriver } from '../src/ai/AIDriver';
import { Race } from '../src/game/Race';
import { defaultLoadout } from '../src/vehicle/Cars';
import { WorldData } from '../src/world/WorldData';
import { HANAGIRI_PASS } from '../src/world/venues';

// @ts-expect-error node
const which: string = (process.argv[2] ?? 'both') as string;
// @ts-expect-error node
const maxT = Number(process.argv[3] ?? 900);

for (const venue of [undefined, HANAGIRI_PASS]) {
  if (which === 'pg' && venue) continue;
  if (which === 'hg' && !venue) continue;
  const w = venue ? new WorldData(venue) : new WorldData();
  const race = new Race(w, Race.soloSpecs(7, defaultLoadout()), 'medium', 0);
  race.targetLaps = venue ? 2 : 3;
  const p = race.enablePursuit(5);
  p.air.from = 2;
  const bot = new AIDriver(w, race.line, 'clean', AI.levels.hard, 9);
  let t = 0;
  let nextLog = 0;
  const counts = new Map<string, number>();
  const rb: string[] = [];
  let unitSec = 0;
  let nearSec = 0;
  let chaseSec = 0;
  let joinedSec = 0;
  const N = w.samples.length;
  const gapOf = (a: number, b: number) => {
    const L = w.trackLength;
    let d = b - a;
    if (d > L / 2) d -= L;
    if (d < -L / 2) d += L;
    return d;
  };
  console.log(`\n=== ${venue ? 'Hanagiri' : 'Proving Grounds'}: ${(w.trackLength / 1000).toFixed(2)} km, ${race.targetLaps} laps ===`);
  while (!race.over && t < maxT) {
    const me = race.player;
    if (p.bustedT <= 0) bot.update(me, race.cars.concat(p.traffic()), DT, race.held ? -race.countdown : race.time, 0);
    race.step({ ...me.input }, DT);
    for (const c of race.cars) c.s.impacts.length = 0;
    for (const e of p.events) {
      counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
      if (e.type === 'roadblock') {
        const blocks = p.obstacles.filter((o) => o.group === 'roadblock');
        const c = blocks[0];
        if (c) {
          const hit = w.nearestTrack(c.x, c.z)!;
          const lead = race.cars.reduce((a, b) => (race.distanceOf(b) > race.distanceOf(a) ? b : a));
          const ahead = gapOf(lead.trackS, hit.s);
          const y = w.samples[hit.index].y;
          const gy = Math.max(...blocks.map((o) => Math.abs(w.heightAt(o.x, o.z) - y)));
          rb.push(`t=${t.toFixed(0)} ${ahead.toFixed(0)} m ahead of ${lead.name}, curv R=${(1 / Math.max(1e-4, Math.abs(w.samples[hit.index].curv))).toFixed(0)} m, height spread ${gy.toFixed(2)} m, ${blocks.length} pieces`);
        }
      }
    }
    p.events.length = 0;
    t += DT;
    if (p.joined) {
      joinedSec += DT;
      const act = p.units.filter((u) => u.active);
      unitSec += act.length * DT;
      if (act.some((u) => u.target && Math.hypot(u.car.s.x - u.target.s.x, u.car.s.z - u.target.s.z) < 60)) nearSec += DT;
      if (act.some((u) => u.target === me && Math.hypot(u.car.s.x - me.s.x, u.car.s.z - me.s.z) < 60)) chaseSec += DT;
    }
    if (t >= nextLog) {
      nextLog += 20;
      if (!p.joined) continue;
      const act = p.units.filter((u) => u.active);
      const tgt = act.map((u) => `${u.kind[0]}${u.id}:${u.target ? (u.target === me ? 'ME' : u.target.name.split(' ')[0]) : '-'}@${u.target ? gapOf(u.car.trackS, u.target.trackS).toFixed(0) : '?'}/${u.role[0]}/${Math.round(u.car.s.speed * 3.6)}/${(u.car.s.y - w.heightAt(u.car.s.x, u.car.s.z)).toFixed(1)}`).join(' ');
      const place = race.cars.slice().sort((a, b) => race.distanceOf(b) - race.distanceOf(a));
      const leadGap = (race.distanceOf(place[0]) - race.distanceOf(place[1])) * w.trackLength;
      console.log(`t=${t.toFixed(0)} lap ${race.distanceOf(me).toFixed(2)} heat ${p.heat.toFixed(2)} L${p.level} units ${act.length} heli ${p.heli.mode}${p.heli.active ? '' : '(off)'} lead ${place[0].isPlayer ? 'ME' : place[0].name.split(' ')[0]} +${leadGap.toFixed(0)}m | ${tgt}`);
    }
  }
  console.log(`events: ${[...counts.entries()].filter(([k]) => k !== 'radio').map(([k, v]) => `${k}×${v}`).join(' ')}`);
  console.log(`police on the road ${joinedSec.toFixed(0)} s: avg ${(unitSec / Math.max(1, joinedSec)).toFixed(1)} units; some unit within 60 m of its target ${((nearSec / Math.max(1, joinedSec)) * 100).toFixed(0)} %, of ME ${((chaseSec / Math.max(1, joinedSec)) * 100).toFixed(0)} %`);
  for (const r of rb) console.log('  roadblock', r);
  void N;
}
