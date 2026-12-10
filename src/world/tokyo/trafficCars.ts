// Apex Pursuit 10D: the cars of Tokyo's traffic. Simple low-poly shapes made here in code (no
// download): kei cars, boxy taxis, compact hatches, people carriers, kei trucks and box trucks.
// Forward is +z, the ground is y = 0, x is across the car.
//
// Every vertex carries a part (aK): 0 paint (the car's own colour, per instance), 1 a fixed colour
// (tyres, bumpers, trim), 2 glass, 3 headlamp, 4 tail lamp, 5 roof sign (taxis), 6 indicator.
import * as THREE from 'three';

export type TrafficCarKind = 'kei' | 'taxi' | 'hatch' | 'van' | 'keitruck' | 'boxtruck';

export interface TrafficCarSpec {
  kind: TrafficCarKind;
  L: number; // length
  W: number; // width
  wheelR: number;
  /** car-following: metres it takes up on the road */
  len: number;
}

class Builder {
  pos: number[] = [];
  nrm: number[] = [];
  col: number[] = [];
  part: number[] = [];

  tri(a: number[], c: number[], b: number[], col: number[], k: number): void {
    // (b and c swapped: every face below is listed clockwise seen from outside)
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nrm.push(nx, ny, nz);
      this.col.push(col[0], col[1], col[2]);
      this.part.push(k);
    }
  }
  /** a quad a-b-c-d (clockwise seen from outside) */
  quad(a: number[], b: number[], c: number[], d: number[], col: number[], k: number): void {
    this.tri(a, b, c, col, k);
    this.tri(a, c, d, col, k);
  }
  /**
   * A "ring" solid: two horizontal outlines (bottom at y0, top at y1), each a list of [x, z]
   * points going round the same way, joined by side faces; top and bottom capped.
   * kSide picks each side face's part (index i = from point i to i+1).
   */
  ring(lo: number[][], y0: number, hi: number[][], y1: number, kSide: (i: number) => [number[], number], kTop: [number[], number] | null, kBot: [number[], number] | null): void {
    const n = lo.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [c, k] = kSide(i);
      this.quad([lo[i][0], y0, lo[i][1]], [lo[j][0], y0, lo[j][1]], [hi[j][0], y1, hi[j][1]], [hi[i][0], y1, hi[i][1]], c, k);
    }
    if (kTop) for (let i = 1; i < n - 1; i++) this.tri([hi[0][0], y1, hi[0][1]], [hi[i][0], y1, hi[i][1]], [hi[i + 1][0], y1, hi[i + 1][1]], kTop[0], kTop[1]);
    if (kBot) for (let i = 1; i < n - 1; i++) this.tri([lo[0][0], y0, lo[0][1]], [lo[i + 1][0], y0, lo[i + 1][1]], [lo[i][0], y0, lo[i][1]], kBot[0], kBot[1]);
  }
  /** an axis-aligned box */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: number[], k: number): void {
    const o = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    this.ring(o, y0, o, y1, () => [col, k], [col, k], [col, k]);
  }
  /** a wheel: an 8-sided drum across x */
  wheel(x: number, z: number, r: number, w: number): void {
    const tyre = [0.04, 0.04, 0.045];
    const hub = [0.42, 0.43, 0.45];
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const y0 = r + Math.sin(a0) * r, z0 = z + Math.cos(a0) * r;
      const y1 = r + Math.sin(a1) * r, z1 = z + Math.cos(a1) * r;
      const xo = x + Math.sign(x) * w * 0.5, xi = x - Math.sign(x) * w * 0.5;
      // tread
      if (x > 0) this.quad([xi, y1, z1], [xo, y1, z1], [xo, y0, z0], [xi, y0, z0], tyre, 1);
      else this.quad([xo, y1, z1], [xi, y1, z1], [xi, y0, z0], [xo, y0, z0], tyre, 1);
      // outer face: hub
      const c = [xo, r, z];
      if (x > 0) this.tri(c, [xo, y0, z0], [xo, y1, z1], hub, 1);
      else this.tri(c, [xo, y1, z1], [xo, y0, z0], hub, 1);
    }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aK', new THREE.Float32BufferAttribute(this.part, 1));
    g.computeBoundingSphere();
    return g;
  }
}

const TRIM = [0.06, 0.06, 0.065];
const GLASS = [0.05, 0.07, 0.09];
const PAINT = [1, 1, 1];
const LAMP_H = [0.95, 0.95, 0.9];
const LAMP_T = [0.55, 0.04, 0.03];
const CHROME = [0.55, 0.56, 0.58];

/** a rounded rectangle outline (going round counter-clockwise seen from above: +x left, +z front) */
function outline(hw: number, zr: number, zf: number, cut: number): number[][] {
  return [
    [hw - cut, zr], [hw, zr + cut], [hw, zf - cut], [hw - cut, zf],
    [-hw + cut, zf], [-hw, zf - cut], [-hw, zr + cut], [-hw + cut, zr],
  ];
}
// side faces of an outline: 0 rear-left corner, 1 left, 2 front-left corner, 3 front, 4 front-right, 5 right, 6 rear-right, 7 rear

/**
 * A car body: a lower body (bumper line to the waist) and a greenhouse on top whose glass leans in.
 * zr/zf: rear and front of the body; cabin from cz0 (rear, at the waist) to cz1 (front, at the waist),
 * roof from rz0 to rz1; heights: ground clearance, waist, roof.
 */
function carBody(b: Builder, o: { W: number; zr: number; zf: number; clr: number; waist: number; roof: number; cz0: number; cz1: number; rz0: number; rz1: number; roofIn: number; nose?: number; glassAll?: boolean }): void {
  const hw = o.W / 2;
  const cut = 0.16;
  const lo = outline(hw, o.zr, o.zf, cut);
  // bumper band (dark) then the painted body
  const bump = o.clr + 0.22;
  b.ring(lo, o.clr, lo, bump, (i) => (i === 3 || i === 7 ? [TRIM, 1] : [PAINT, 0]), null, [TRIM, 1]);
  // a lower nose: the front end slopes down to the bumper
  const nose = o.nose ?? 0;
  const hiO = lo.map(([x, z]) => [x * 0.985, z > o.zf - 0.5 ? z - nose : z]);
  b.ring(lo, bump, hiO, o.waist, () => [PAINT, 0], [PAINT, 0], null);
  // greenhouse
  const c0 = outline(hw - 0.05, o.cz0, o.cz1, 0.12).map(([x, z]) => [x, Math.min(Math.max(z, o.zr + nose * 0), o.zf - nose)]);
  const c1 = outline(hw - o.roofIn, o.rz0, o.rz1, 0.1);
  b.ring(c0, o.waist, c1, o.roof, (i) => (o.glassAll || i !== 1 && i !== 5 ? [GLASS, 2] : [GLASS, 2]), [PAINT, 0], null);
  // a thin roof skin a little above, painted (so the roof reads as body colour, the sides as glass)
  const r2 = outline(hw - o.roofIn - 0.02, o.rz0 + 0.03, o.rz1 - 0.03, 0.1);
  b.ring(c1, o.roof, r2, o.roof + 0.04, () => [PAINT, 0], [PAINT, 0], null);
}

function lamps(b: Builder, hw: number, zr: number, zf: number, yH: number, yT: number, nose = 0): void {
  // headlamps on the front face, tail lamps on the back
  const zF = zf + 0.005 - nose * 0.4;
  for (const s of [1, -1]) {
    const x0 = s * (hw - 0.12), x1 = s * (hw - 0.42);
    const xa = s > 0 ? x1 : x0, xb = s > 0 ? x0 : x1;
    b.quad([xb, yH - 0.08, zF], [xa, yH - 0.08, zF], [xa, yH + 0.06, zF], [xb, yH + 0.06, zF], LAMP_H, 3);
    const zB = zr - 0.005;
    b.quad([xa, yT - 0.08, zB], [xb, yT - 0.08, zB], [xb, yT + 0.1, zB], [xa, yT + 0.1, zB], LAMP_T, 4);
  }
}

function wheels(b: Builder, hw: number, zRear: number, zFront: number, r: number): void {
  for (const x of [hw - 0.12, -(hw - 0.12)]) {
    b.wheel(x, zRear, r, 0.2);
    b.wheel(x, zFront, r, 0.2);
  }
}

function build(kind: TrafficCarKind): { geo: THREE.BufferGeometry; spec: TrafficCarSpec } {
  const b = new Builder();
  let L = 4, W = 1.7, r = 0.3;
  switch (kind) {
    case 'kei': {
      // a tall kei box (N-Box, Tanto)
      L = 3.4; W = 1.48; r = 0.28;
      const zr = -L / 2, zf = L / 2;
      carBody(b, { W, zr, zf, clr: 0.16, waist: 0.95, roof: 1.75, cz0: zr + 0.05, cz1: zf - 0.55, rz0: zr + 0.12, rz1: zf - 0.95, roofIn: 0.07, nose: 0.18 });
      lamps(b, W / 2, zr, zf, 0.8, 0.85, 0.18);
      wheels(b, W / 2, zr + 0.6, zf - 0.6, r);
      break;
    }
    case 'taxi': {
      // the boxy Tokyo taxi: a three-box sedan with a roof sign
      L = 4.6; W = 1.7; r = 0.31;
      const zr = -L / 2, zf = L / 2;
      carBody(b, { W, zr, zf, clr: 0.17, waist: 0.82, roof: 1.5, cz0: zr + 0.95, cz1: zf - 1.25, rz0: zr + 1.35, rz1: zf - 1.85, roofIn: 0.12 });
      lamps(b, W / 2, zr, zf, 0.66, 0.68);
      wheels(b, W / 2, zr + 0.85, zf - 0.85, r);
      // roof sign (lit at night) and chrome bumpers
      b.box(-0.18, 0.18, 1.54, 1.72, -0.3, 0.05, [0.95, 0.9, 0.7], 5);
      b.box(-W / 2 + 0.1, W / 2 - 0.1, 0.3, 0.38, zf, zf + 0.06, CHROME, 1);
      b.box(-W / 2 + 0.1, W / 2 - 0.1, 0.3, 0.38, zr - 0.06, zr, CHROME, 1);
      break;
    }
    case 'hatch': {
      L = 4.0; W = 1.7; r = 0.3;
      const zr = -L / 2, zf = L / 2;
      carBody(b, { W, zr, zf, clr: 0.15, waist: 0.85, roof: 1.5, cz0: zr + 0.15, cz1: zf - 1.15, rz0: zr + 0.3, rz1: zf - 1.75, roofIn: 0.13, nose: 0.1 });
      lamps(b, W / 2, zr, zf, 0.7, 0.9, 0.1);
      wheels(b, W / 2, zr + 0.7, zf - 0.72, r);
      break;
    }
    case 'van': {
      // a big people carrier (Alphard): tall, long glass
      L = 4.9; W = 1.85; r = 0.34;
      const zr = -L / 2, zf = L / 2;
      carBody(b, { W, zr, zf, clr: 0.18, waist: 1.0, roof: 1.9, cz0: zr + 0.1, cz1: zf - 0.9, rz0: zr + 0.2, rz1: zf - 1.45, roofIn: 0.08, nose: 0.2 });
      lamps(b, W / 2, zr, zf, 0.88, 1.0, 0.2);
      wheels(b, W / 2, zr + 0.85, zf - 0.95, r);
      b.box(-0.5, 0.5, 0.5, 0.95, zf - 0.02, zf + 0.01, CHROME, 1); // grille
      break;
    }
    case 'keitruck': {
      // kei truck (Carry): a cab and an open bed with low sides
      L = 3.4; W = 1.48; r = 0.27;
      const zr = -L / 2, zf = L / 2;
      const cabRear = zf - 1.35;
      carBody(b, { W, zr: cabRear, zf, clr: 0.18, waist: 1.0, roof: 1.8, cz0: cabRear + 0.02, cz1: zf - 0.25, rz0: cabRear + 0.05, rz1: zf - 0.5, roofIn: 0.07 });
      // bed: floor and low gates
      b.box(-W / 2, W / 2, 0.55, 0.65, zr, cabRear - 0.05, PAINT, 0);
      b.box(-W / 2, -W / 2 + 0.05, 0.65, 0.95, zr, cabRear - 0.05, PAINT, 0);
      b.box(W / 2 - 0.05, W / 2, 0.65, 0.95, zr, cabRear - 0.05, PAINT, 0);
      b.box(-W / 2, W / 2, 0.65, 0.95, zr, zr + 0.05, PAINT, 0);
      b.box(-W / 2 + 0.05, W / 2 - 0.05, 0.25, 0.55, zr + 0.3, cabRear - 0.2, TRIM, 1); // chassis
      lamps(b, W / 2, zr, zf, 0.85, 0.5);
      wheels(b, W / 2, zr + 0.75, zf - 0.55, r);
      break;
    }
    case 'boxtruck': {
      // a small box truck (Elf, Canter): cab-over and a tall cargo box
      L = 6.0; W = 1.95; r = 0.38;
      const zr = -L / 2, zf = L / 2;
      const cabRear = zf - 1.55;
      carBody(b, { W, zr: cabRear, zf, clr: 0.3, waist: 1.25, roof: 2.25, cz0: cabRear + 0.05, cz1: zf - 0.08, rz0: cabRear + 0.08, rz1: zf - 0.3, roofIn: 0.06 });
      b.box(-W / 2 - 0.05, W / 2 + 0.05, 0.75, 2.9, zr, cabRear - 0.12, [0.86, 0.87, 0.86], 1); // the box: white
      b.box(-W / 2 + 0.15, W / 2 - 0.15, 0.35, 0.75, zr + 0.2, cabRear, TRIM, 1); // chassis
      lamps(b, W / 2, zr, zf, 0.75, 0.6);
      wheels(b, W / 2, zr + 1.2, zf - 0.85, r);
      break;
    }
  }
  return { geo: b.geometry(), spec: { kind, L, W, wheelR: r, len: L } };
}

let cache: { geo: THREE.BufferGeometry; spec: TrafficCarSpec }[] | null = null;
export const TRAFFIC_KINDS: TrafficCarKind[] = ['kei', 'taxi', 'hatch', 'van', 'keitruck', 'boxtruck'];
/** how common each kind is on Tokyo streets */
export const TRAFFIC_MIX = [0.3, 0.17, 0.2, 0.14, 0.11, 0.08];

export function trafficCarModels(): { geo: THREE.BufferGeometry; spec: TrafficCarSpec }[] {
  cache ??= TRAFFIC_KINDS.map(build);
  return cache;
}

/** paint colours by kind: mostly white, silver, black and grey, as in Japan; taxis in fleet colours */
export const TRAFFIC_PAINT: Record<TrafficCarKind, number[]> = {
  kei: [0xf2f2ee, 0xf2f2ee, 0xc9ccd1, 0x1a1b1e, 0xe8d9b5, 0x9fb7c9, 0xc94a3c, 0x7a8a6a],
  taxi: [0x101114, 0x101114, 0xe8c330, 0x2d5d3b, 0xd9d4c6, 0x2b3c6b],
  hatch: [0xf2f2ee, 0xc9ccd1, 0x1a1b1e, 0x8c1f24, 0x2b4a7e, 0x8a8f96],
  van: [0xf2f2ee, 0x1a1b1e, 0x1a1b1e, 0xc9ccd1, 0x3d3f44],
  keitruck: [0xf2f2ee, 0xf2f2ee, 0xc9ccd1, 0x6f8fa8],
  boxtruck: [0xf2f2ee, 0x3a6ea5, 0x2f7d4f, 0xc9ccd1],
};
