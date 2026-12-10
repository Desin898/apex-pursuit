// Apex Pursuit 10D: Tokyo's traffic (free roam). Cars drive the city's lanes (from OpenStreetMap,
// on the left, one-way streets kept), follow the car in front, take turns at junctions, brake for
// you, and get shoved when you hit them. They appear out of sight round you and go when far behind.
import * as THREE from 'three';
import type { WorldData } from '../WorldData';
import { trafficCarModels, TRAFFIC_KINDS, TRAFFIC_MIX, TRAFFIC_PAINT } from './trafficCars';

/** m/s each kind of street is driven at (trunk / primary, secondary, tertiary, small streets) */
const SPEED = [15, 12.5, 11, 8.3];
const SPAWN_MIN = 110;
const SPAWN_MAX = 330;
const DESPAWN = 420;
const CELL = 64;

interface Net {
  nx: Float32Array; // node x, z
  from: Uint32Array;
  to: Uint32Array;
  kind: Uint8Array;
  p0: Uint32Array; // first point of each edge
  pn: Uint16Array; // its point count
  px: Float32Array; // points x, z
  ps: Float32Array; // distance along the edge at each point
  len: Float32Array; // edge length
  outStart: Uint32Array; // edges leaving each node (CSR)
  outList: Uint32Array;
  inCount: Uint8Array;
  grid: Map<number, number[]>; // cell → edges with a point in it
}

interface Car {
  on: boolean;
  type: number;
  e: number; // edge
  s: number; // m along the edge (or the link)
  next: number; // the edge after this one (-1 = not chosen)
  /** the curve across a junction from this edge's end to the next edge's start: p0, control, p2 */
  link: number[] | null;
  linkLen: number;
  v: number;
  vmax: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hx: number; // heading (unit)
  hz: number;
  brake: number;
  wait: number; // s waited at a junction
  holds: number; // node it holds (-1 none)
  // shoved: off the lane, sliding to a stop
  hit: boolean;
  hvx: number;
  hvz: number;
  hyr: number;
  hitT: number;
  len: number;
  hw: number;
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3(1, 1, 1);
const tmpC = new THREE.Color();

function decode(b64: string): Promise<ArrayBuffer> {
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const ds = new DecompressionStream('gzip');
  return new Response(new Blob([u]).stream().pipeThrough(ds)).arrayBuffer();
}

function parse(buf: ArrayBuffer): Net {
  const dv = new DataView(buf);
  let o = 4;
  const N = dv.getUint32(o, true);
  const E = dv.getUint32(o + 4, true);
  o += 8;
  const nx = new Float32Array(buf.slice(o, o + N * 8));
  o += N * 8;
  const from = new Uint32Array(E), to = new Uint32Array(E), kind = new Uint8Array(E), pn = new Uint16Array(E), p0 = new Uint32Array(E);
  const x0 = new Float32Array(E), z0 = new Float32Array(E);
  let tot = 0;
  for (let i = 0; i < E; i++) {
    from[i] = dv.getUint32(o, true);
    to[i] = dv.getUint32(o + 4, true);
    kind[i] = dv.getUint8(o + 8);
    pn[i] = dv.getUint16(o + 9, true);
    x0[i] = dv.getFloat32(o + 11, true);
    z0[i] = dv.getFloat32(o + 15, true);
    o += 19;
    p0[i] = tot;
    tot += pn[i];
  }
  const px = new Float32Array(tot * 2);
  const ps = new Float32Array(tot);
  const len = new Float32Array(E);
  const d = new Int8Array(buf, o);
  let k = 0;
  for (let i = 0; i < E; i++) {
    let x = x0[i], z = z0[i];
    let j = p0[i];
    px[j * 2] = x;
    px[j * 2 + 1] = z;
    ps[j] = 0;
    for (let n = 1; n < pn[i]; n++) {
      const nx2 = x + d[k * 2] / 8, nz2 = z + d[k * 2 + 1] / 8;
      k++;
      j++;
      ps[j] = ps[j - 1] + Math.hypot(nx2 - x, nz2 - z);
      x = nx2;
      z = nz2;
      px[j * 2] = x;
      px[j * 2 + 1] = z;
    }
    len[i] = ps[j];
  }
  const outStart = new Uint32Array(N + 1);
  const inCount = new Uint8Array(N);
  for (let i = 0; i < E; i++) {
    outStart[from[i] + 1]++;
    inCount[to[i]] = Math.min(255, inCount[to[i]] + 1);
  }
  for (let i = 0; i < N; i++) outStart[i + 1] += outStart[i];
  const fill = outStart.slice(0, N);
  const outList = new Uint32Array(E);
  for (let i = 0; i < E; i++) outList[fill[from[i]]++] = i;
  const grid = new Map<number, number[]>();
  for (let i = 0; i < E; i++) {
    if (len[i] < 6) continue;
    const seen = new Set<number>();
    for (let j = p0[i]; j < p0[i] + pn[i]; j++) {
      const c = cellKey(px[j * 2], px[j * 2 + 1]);
      if (seen.has(c)) continue;
      seen.add(c);
      let l = grid.get(c);
      if (!l) grid.set(c, (l = []));
      l.push(i);
    }
  }
  return { nx, from, to, kind, p0, pn, px, ps, len, outStart, outList, inCount, grid };
}

function cellKey(x: number, z: number): number {
  return (Math.floor(x / CELL) + 4096) * 8192 + (Math.floor(z / CELL) + 4096);
}

export class Traffic {
  private net: Net | null = null;
  private cars: Car[] = [];
  private meshes: THREE.InstancedMesh[] = [];
  private brakeAttr: THREE.InstancedBufferAttribute[] = [];
  private holds = new Map<number, { id: number; hx: number; hz: number; t: number }>();
  /** how many cars to keep round the player (0 = no traffic) */
  target = 0;
  private active = false;
  readonly u = { uNight: { value: 0 } };
  private rnd = 1;
  private loading = false;

  constructor(private scene: THREE.Scene, private world: WorldData, private base: string) {
    const models = trafficCarModels();
    const mat = trafficMaterial(this.u);
    for (let t = 0; t < models.length; t++) {
      const m = new THREE.InstancedMesh(models[t].geo, mat, 24);
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = true;
      m.receiveShadow = true;
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(24 * 3), 3);
      const br = new THREE.InstancedBufferAttribute(new Float32Array(24), 1);
      br.setUsage(THREE.DynamicDrawUsage);
      m.geometry = models[t].geo.clone();
      m.geometry.setAttribute('iBrake', br);
      this.brakeAttr.push(br);
      m.visible = false;
      scene.add(m);
      this.meshes.push(m);
    }
  }

  private random(): number {
    // a small LCG (repeatable, cheap)
    this.rnd = (this.rnd * 1664525 + 1013904223) >>> 0;
    return this.rnd / 4294967296;
  }

  private load(): void {
    if (this.loading) return;
    this.loading = true;
    const w = window as unknown as { __apexTraffic?: (b: string) => void };
    w.__apexTraffic = (b64: string) => {
      decode(b64)
        .then((buf) => {
          this.net = parse(buf);
        })
        .catch(() => {});
    };
    const sc = document.createElement('script');
    sc.src = `${this.base}traffic.js`;
    sc.async = true;
    document.head.appendChild(sc);
  }

  /** turn the traffic on (free roam in the city) or off */
  setActive(on: boolean, count: number): void {
    this.active = on;
    this.target = on ? count : 0;
    if (on) this.load();
    if (!on) {
      for (const c of this.cars) c.on = false;
      this.holds.clear();
      for (const m of this.meshes) {
        m.count = 0;
        m.visible = false;
      }
    }
  }

  // ── lanes ──
  private pointAt(e: number, s: number, out: number[]): void {
    const n = this.net!;
    const a = n.p0[e], cnt = n.pn[e];
    let lo = 0, hi = cnt - 1;
    s = Math.max(0, Math.min(n.len[e], s));
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (n.ps[a + m] <= s) lo = m;
      else hi = m;
    }
    const s0 = n.ps[a + lo], s1 = n.ps[a + hi];
    const t = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
    const x0 = n.px[(a + lo) * 2], z0 = n.px[(a + lo) * 2 + 1];
    const x1 = n.px[(a + hi) * 2], z1 = n.px[(a + hi) * 2 + 1];
    out[0] = x0 + (x1 - x0) * t;
    out[1] = z0 + (z1 - z0) * t;
    const l = Math.hypot(x1 - x0, z1 - z0) || 1;
    out[2] = (x1 - x0) / l;
    out[3] = (z1 - z0) / l;
  }

  /** the lane after e at its far junction: anything but straight back the way it came */
  private pickNext(e: number): number {
    const n = this.net!;
    const node = n.to[e];
    const a = n.outStart[node], b = n.outStart[node + 1];
    if (b <= a) return -1;
    let best = -1;
    for (let tries = 0; tries < 4; tries++) {
      const c = n.outList[a + Math.floor(this.random() * (b - a))];
      if (n.to[c] === n.from[e] && b - a > 1) continue; // no U-turns
      best = c;
      break;
    }
    if (best < 0) best = n.outList[a];
    return best;
  }

  private makeLink(c: Car): void {
    const n = this.net!;
    const pe = [0, 0, 0, 0], pn2 = [0, 0, 0, 0];
    this.pointAt(c.e, n.len[c.e], pe);
    this.pointAt(c.next, 0, pn2);
    const node = n.to[c.e];
    const cx = n.nx[node * 2], cz = n.nx[node * 2 + 1];
    // control point: where the two lanes' lines meet, roughly (half-way to the node centre)
    const mx = (pe[0] + pn2[0]) / 2, mz = (pe[1] + pn2[1]) / 2;
    const kx = mx + (cx - mx) * 0.5, kz = mz + (cz - mz) * 0.5;
    c.link = [pe[0], pe[1], kx, kz, pn2[0], pn2[1]];
    c.linkLen = Math.hypot(kx - pe[0], kz - pe[1]) + Math.hypot(pn2[0] - kx, pn2[1] - kz);
  }

  // ── spawning ──
  private spawn(c: Car, px: number, pz: number, hx: number, hz: number): boolean {
    const n = this.net!;
    // a random lane in a random cell in the ring round the player, ahead of them more often
    for (let tries = 0; tries < 6; tries++) {
      const ang = this.random() * Math.PI * 2;
      const r = SPAWN_MIN + this.random() * (SPAWN_MAX - SPAWN_MIN);
      let x = px + Math.cos(ang) * r, z = pz + Math.sin(ang) * r;
      if (this.random() < 0.5) {
        x = px + hx * r + (this.random() - 0.5) * 160;
        z = pz + hz * r + (this.random() - 0.5) * 160;
      }
      const l = n.grid.get(cellKey(x, z));
      if (!l || !l.length) continue;
      const e = l[Math.floor(this.random() * l.length)];
      const s = this.random() * n.len[e];
      const p = [0, 0, 0, 0];
      this.pointAt(e, s, p);
      const d = Math.hypot(p[0] - px, p[1] - pz);
      if (d < SPAWN_MIN * 0.85) continue;
      // not on top of another car
      let clear = true;
      for (const o of this.cars) if (o.on && Math.abs(o.x - p[0]) < 14 && Math.abs(o.z - p[1]) < 14) clear = false;
      if (!clear) continue;
      const r1 = this.random();
      let t = 0;
      for (let acc = TRAFFIC_MIX[0]; t < TRAFFIC_MIX.length - 1 && r1 > acc; ) acc += TRAFFIC_MIX[++t];
      const kind = n.kind[e];
      // trucks keep off the smallest lanes less often; taxis everywhere
      const spec = trafficCarModels()[t].spec;
      c.on = true;
      c.type = t;
      c.e = e;
      c.s = s;
      c.next = -1;
      c.link = null;
      c.vmax = SPEED[kind] * (0.85 + this.random() * 0.25);
      c.v = c.vmax * 0.8;
      c.x = p[0];
      c.z = p[1];
      c.hx = p[2];
      c.hz = p[3];
      c.yaw = Math.atan2(p[2], p[3]);
      c.y = this.world.heightAt(c.x, c.z);
      c.brake = 0;
      c.wait = 0;
      c.holds = -1;
      c.hit = false;
      c.len = spec.len;
      c.hw = spec.W / 2;
      const pal = TRAFFIC_PAINT[TRAFFIC_KINDS[t]];
      (c as unknown as { col: number }).col = pal[Math.floor(this.random() * pal.length)];
      return true;
    }
    return false;
  }

  private release(c: Car): void {
    if (c.holds >= 0) {
      const h = this.holds.get(c.holds);
      if (h && h.id === this.cars.indexOf(c)) this.holds.delete(c.holds);
      c.holds = -1;
    }
  }

  /**
   * Per frame. player: position, velocity and heading of the player's car; night 0..1;
   * others: other cars to keep clear of (x, z).
   */
  update(dt: number, player: { x: number; z: number; vx: number; vz: number; yaw: number }, night: number, others: { x: number; z: number }[] = []): void {
    this.u.uNight.value = night;
    if (!this.active || !this.net) return;
    const n = this.net;
    const hx = Math.sin(player.yaw), hz = Math.cos(player.yaw);
    while (this.cars.length < this.target) {
      this.cars.push({ on: false, type: 0, e: 0, s: 0, next: -1, link: null, linkLen: 0, v: 0, vmax: 10, x: 0, y: 0, z: 0, yaw: 0, hx: 0, hz: 1, brake: 0, wait: 0, holds: -1, hit: false, hvx: 0, hvz: 0, hyr: 0, hitT: 0, len: 4, hw: 0.8 });
    }
    // a few spawns a frame at most
    let spawns = 3;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (!c.on) {
        if (i < this.target && spawns-- > 0) this.spawn(c, player.x, player.z, hx, hz);
        continue;
      }
      const d = Math.hypot(c.x - player.x, c.z - player.z);
      // gone far behind (or long after a crash and out of sight): make room for a new one
      const behind = (c.x - player.x) * hx + (c.z - player.z) * hz < 0;
      if (d > DESPAWN || (behind && d > SPAWN_MAX) || (c.hit && c.hitT > 12 && d > 60) || i >= this.target) {
        this.release(c);
        c.on = false;
      }
    }
    const P = [0, 0, 0, 0];
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (!c.on) continue;
      if (c.hit) {
        this.slide(c, dt);
        continue;
      }
      // ── how fast: the speed of the street, the car in front, the player, a junction ──
      let gap = 60;
      for (let j = 0; j < this.cars.length; j++) {
        if (j === i) continue;
        const o = this.cars[j];
        if (!o.on) continue;
        const rx = o.x - c.x, rz = o.z - c.z;
        const ahead = rx * c.hx + rz * c.hz;
        if (ahead <= 0 || ahead > 45) continue;
        const lat = Math.abs(rx * c.hz - rz * c.hx);
        if (lat > 1.9) continue;
        gap = Math.min(gap, ahead - (c.len + o.len) / 2);
      }
      {
        const rx = player.x - c.x, rz = player.z - c.z;
        const ahead = rx * c.hx + rz * c.hz;
        const lat = Math.abs(rx * c.hz - rz * c.hx);
        if (ahead > 0 && ahead < 50 && lat < 2.6) gap = Math.min(gap, ahead - c.len / 2 - 2.6);
      }
      for (const o of others) {
        const rx = o.x - c.x, rz = o.z - c.z;
        const ahead = rx * c.hx + rz * c.hz;
        const lat = Math.abs(rx * c.hz - rz * c.hx);
        if (ahead > 0 && ahead < 45 && lat < 2.4) gap = Math.min(gap, ahead - c.len / 2 - 2.4);
      }
      // junction: hold the crossing while going through; wait if a crossing car holds it
      const onLane = !c.link;
      const toEnd = onLane ? n.len[c.e] - c.s : 0;
      const node = n.to[c.e];
      const busy = n.inCount[node] > 2 || n.outStart[node + 1] - n.outStart[node] > 2;
      if (onLane && busy && toEnd < 14 && c.holds !== node) {
        const h = this.holds.get(node);
        const now = performance.now() / 1000;
        if (!h || h.t < now - 8 || Math.abs(h.hx * c.hx + h.hz * c.hz) > 0.85 || (c.wait > 5 && this.random() < 0.02)) {
          this.release(c);
          this.holds.set(node, { id: i, hx: c.hx, hz: c.hz, t: now });
          c.holds = node;
          c.wait = 0;
        } else {
          gap = Math.min(gap, toEnd - 2);
          if (c.v < 0.5) c.wait += dt;
        }
      }
      // IDM-like: ease to the street's speed, keep a time gap, brake hard when close
      const v = c.v;
      const want = 2.5 + v * 1.3;
      let acc = 2.2 * (1 - Math.pow(v / c.vmax, 4)) - 3.5 * Math.pow(Math.max(0, want) / Math.max(0.5, gap), 2);
      if (gap < 1.5) acc = -9;
      // slow for corners: through a junction a little slower
      if (c.link) acc = Math.min(acc, (c.vmax * 0.65 - v) * 1.5);
      acc = Math.max(-9, Math.min(2.6, acc));
      c.v = Math.max(0, v + acc * dt);
      c.brake = acc < -0.8 || c.v < 0.3 ? 1 : 0;
      // ── move along ──
      c.s += c.v * dt;
      if (c.link) {
        if (c.s >= c.linkLen) {
          c.s -= c.linkLen;
          c.e = c.next;
          c.next = -1;
          c.link = null;
        }
      } else if (c.s >= n.len[c.e]) {
        if (c.next < 0) c.next = this.pickNext(c.e);
        if (c.next < 0) {
          c.on = false;
          continue;
        }
        c.s -= n.len[c.e];
        this.makeLink(c);
      }
      if (!c.link && c.holds >= 0 && c.holds !== n.to[c.e] && c.s > 8) this.release(c);
      // pose
      let x: number, z: number, tx: number, tz: number;
      if (c.link) {
        const L = c.link;
        const t = Math.min(1, c.s / Math.max(0.1, c.linkLen));
        const a = 1 - t;
        x = a * a * L[0] + 2 * a * t * L[2] + t * t * L[4];
        z = a * a * L[1] + 2 * a * t * L[3] + t * t * L[5];
        tx = 2 * a * (L[2] - L[0]) + 2 * t * (L[4] - L[2]);
        tz = 2 * a * (L[3] - L[1]) + 2 * t * (L[5] - L[3]);
        const l = Math.hypot(tx, tz) || 1;
        tx /= l;
        tz /= l;
      } else {
        this.pointAt(c.e, c.s, P);
        x = P[0];
        z = P[1];
        tx = P[2];
        tz = P[3];
      }
      // turn smoothly towards the lane's heading
      const k = Math.min(1, dt * 8);
      c.hx += (tx - c.hx) * k;
      c.hz += (tz - c.hz) * k;
      const hl = Math.hypot(c.hx, c.hz) || 1;
      c.hx /= hl;
      c.hz /= hl;
      c.x = x;
      c.z = z;
      c.yaw = Math.atan2(c.hx, c.hz);
      c.y = this.world.heightAt(x, z);
      // hit by the player?
      this.checkHit(c, player);
    }
    this.draw();
  }

  /** a car the player hit: it leaves its lane and slides to a stop (then waits to be cleared) */
  private slide(c: Car, dt: number): void {
    c.hitT += dt;
    const sp = Math.hypot(c.hvx, c.hvz);
    const dec = Math.min(sp, 7 * dt);
    if (sp > 0) {
      c.hvx -= (c.hvx / sp) * dec;
      c.hvz -= (c.hvz / sp) * dec;
    }
    c.hyr *= Math.max(0, 1 - dt * 2.5);
    c.x += c.hvx * dt;
    c.z += c.hvz * dt;
    c.yaw += c.hyr * dt;
    c.hx = Math.sin(c.yaw);
    c.hz = Math.cos(c.yaw);
    c.y = this.world.heightAt(c.x, c.z);
    c.brake = 1;
    c.v = 0;
  }

  private checkHit(c: Car, p: { x: number; z: number; vx: number; vz: number }): void {
    const rx = p.x - c.x, rz = p.z - c.z;
    if (Math.abs(rx) > 6 || Math.abs(rz) > 6) return;
    const along = rx * c.hx + rz * c.hz;
    const lat = rx * c.hz - rz * c.hx;
    if (Math.abs(along) > c.len / 2 + 1.6 || Math.abs(lat) > c.hw + 1.0) return;
    // relative speed of the player into this car
    const cvx = c.hx * c.v, cvz = c.hz * c.v;
    const dvx = p.vx - cvx, dvz = p.vz - cvz;
    const rel = Math.hypot(dvx, dvz);
    if (rel < 2.5) return;
    this.release(c);
    c.hit = true;
    c.hitT = 0;
    const k = Math.min(1, rel / 25);
    c.hvx = cvx + dvx * (0.45 + 0.25 * k);
    c.hvz = cvz + dvz * (0.45 + 0.25 * k);
    c.hyr = (this.random() - 0.5) * 3 * k + Math.sign(lat || 1) * -1.2 * k;
  }

  /** the cars as obstacles for every car's physics: two circles each */
  collide(x: number, z: number, r: number, cb: (nx: number, nz: number, pen: number, px: number, pz: number) => void): void {
    if (!this.active) return;
    for (const c of this.cars) {
      if (!c.on) continue;
      if (Math.abs(c.x - x) > 8 || Math.abs(c.z - z) > 8) continue;
      const off = c.len / 2 - c.hw;
      for (const s of [-1, 1]) {
        const cx = c.x + c.hx * off * s, cz = c.z + c.hz * off * s;
        const dx = x - cx, dz = z - cz;
        const d = Math.hypot(dx, dz);
        const rr = r + c.hw + 0.05;
        if (d < rr && d > 1e-4) cb(dx / d, dz / d, rr - d, cx + (dx / d) * c.hw, cz + (dz / d) * c.hw);
      }
    }
  }

  private draw(): void {
    const counts = this.meshes.map(() => 0);
    for (const c of this.cars) {
      if (!c.on) continue;
      const t = c.type;
      const m = this.meshes[t];
      const i = counts[t]++;
      if (i >= 24) continue;
      // nose up or down with the slope
      const yf = this.world.heightAt(c.x + c.hx * 1.5, c.z + c.hz * 1.5);
      const yb = this.world.heightAt(c.x - c.hx * 1.5, c.z - c.hz * 1.5);
      tmpE.set(-Math.atan2(yf - yb, 3), c.yaw, 0, 'YXZ');
      tmpQ.setFromEuler(tmpE);
      tmpP.set(c.x, (yf + yb) / 2, c.z);
      tmpM.compose(tmpP, tmpQ, tmpS);
      m.setMatrixAt(i, tmpM);
      tmpC.setHex((c as unknown as { col: number }).col);
      m.setColorAt(i, tmpC);
      this.brakeAttr[t].setX(i, c.brake);
    }
    for (let t = 0; t < this.meshes.length; t++) {
      const m = this.meshes[t];
      m.count = Math.min(24, counts[t]);
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      this.brakeAttr[t].needsUpdate = true;
    }
  }

  /** for the minimap: where the traffic is */
  positions(out: { x: number; z: number }[]): void {
    out.length = 0;
    for (const c of this.cars) if (c.on) out.push({ x: c.x, z: c.z });
  }
}

/** paint from the instance colour; glass, lamps (lit at night and when braking), roof signs */
function trafficMaterial(u: Traffic['u']): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.15 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = u.uNight;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aK;
attribute float iBrake;
varying float vK;
varying float vBrake;`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
vK = aK;
vBrake = iBrake;
// the instance colour is the paint: only the painted parts take it
#ifdef USE_INSTANCING_COLOR
vColor.xyz = aK < 0.5 ? color.xyz * instanceColor.xyz : color.xyz;
#endif`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uNight;
varying float vK;
varying float vBrake;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
if (vK > 1.5 && vK < 2.5) roughnessFactor = 0.06; // glass
else if (vK < 0.5) roughnessFactor = 0.28; // paint (clear coat)`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
if (vK > 1.5 && vK < 2.5) metalnessFactor = 0.6;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (vK > 2.5 && vK < 3.5) totalEmissiveRadiance += vec3(1.0, 0.96, 0.85) * (0.15 + 3.2 * uNight); // headlamps
else if (vK > 3.5 && vK < 4.5) totalEmissiveRadiance += vec3(1.0, 0.06, 0.03) * (0.1 + 1.6 * uNight + 2.4 * vBrake); // tail lamps, brighter braking
else if (vK > 4.5 && vK < 5.5) totalEmissiveRadiance += vec3(1.0, 0.85, 0.5) * (0.1 + 1.5 * uNight); // taxi roof sign`,
      );
  };
  m.customProgramCacheKey = () => 'apex-traffic';
  return m;
}
