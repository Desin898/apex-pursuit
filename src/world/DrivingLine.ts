// ─────────────────────────────────────────────────────────────────────────────
// DrivingLine (8A) — the Forza-style driving line: chevrons painted along the racing line ahead
// of you, coloured by what your speed means for each one. Blue: you're fine, keep going. Yellow:
// ease off, you'll need to slow for this. Red: brake now, you can't make it otherwise. The colour
// comes from your speed now, the planned safe speed at each chevron (the AI's racing line) and
// the braking distance left to get there, so it changes as you drive: arrive slower and the red
// turns yellow, then blue. "Braking only" shows just the yellow and red parts, like Forza.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import type { WorldData } from './WorldData';
import type { RacingLine } from '../ai/RacingLine';
import { WORLD } from '../config';

export type LineMode = 'full' | 'braking' | 'off';

const COUNT = 64; // chevrons drawn ahead
const SPACING = 3.2; // metres between chevrons
const BLUE = new THREE.Color(0x2d8cff);
const YELLOW = new THREE.Color(0xffc21a);
const RED = new THREE.Color(0xff2b1f);

export class DrivingLine {
  readonly mesh: THREE.InstancedMesh;
  private mat: THREE.MeshBasicMaterial;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private col = new THREE.Color();
  private up = new THREE.Vector3(0, 1, 0);
  /** smoothed colour per chevron (so it doesn't flicker) */
  private heat = new Float32Array(COUNT);
  mode: LineMode = 'full';
  /** the player car's braking power (m/s²) used to judge red/yellow */
  brake = 11;

  constructor(
    private world: WorldData,
    private line: RacingLine,
    scene: THREE.Scene,
  ) {
    const g = new THREE.PlaneGeometry(1.7, 1.5).rotateX(-Math.PI / 2).rotateY(Math.PI); // canvas top → +z (forward)
    this.mat = new THREE.MeshBasicMaterial({
      map: chevronTexture(),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
      fog: true,
    });
    this.mesh = new THREE.InstancedMesh(g, this.mat, COUNT);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    scene.add(this.mesh);
  }

  setLine(line: RacingLine): void {
    this.line = line;
  }

  /** per frame: lay the chevrons ahead of the car at trackS (m along the lap), speed in m/s */
  update(trackS: number, speed: number, onTrack: boolean, dt: number): void {
    const show = this.mode !== 'off' && onTrack;
    this.mesh.visible = show;
    if (!show) return;
    const S = this.world.samples;
    const n = S.length;
    const ds = WORLD.sampleSpacing;
    const L = n * ds;
    const k = Math.min(1, dt * 6);
    // the first chevron a few metres ahead, snapped to the spacing so they don't slide along
    const start = Math.ceil((trackS + 6) / SPACING) * SPACING;
    let shown = 0;
    for (let c = 0; c < COUNT; c++) {
      const s = start + c * SPACING;
      const dist = s - trackS;
      const fi = (((s % L) + L) % L) / ds;
      const i0 = Math.floor(fi) % n;
      const i1 = (i0 + 1) % n;
      const t = fi - Math.floor(fi);
      const a = S[i0];
      const b = S[i1];
      const off = this.line.off[i0] * (1 - t) + this.line.off[i1] * t;
      const nx = a.nx * (1 - t) + b.nx * t;
      const nz = a.nz * (1 - t) + b.nz * t;
      const x = a.x * (1 - t) + b.x * t + nx * off;
      const z = a.z * (1 - t) + b.z * t + nz * off;
      // the heading of the line there
      const j0 = (i0 - 2 + n) % n;
      const j1 = (i0 + 2) % n;
      const hx = S[j1].x + S[j1].nx * this.line.off[j1] - (S[j0].x + S[j0].nx * this.line.off[j0]);
      const hz = S[j1].z + S[j1].nz * this.line.off[j1] - (S[j0].z + S[j0].nz * this.line.off[j0]);
      const yaw = Math.atan2(hx, hz);
      // what your speed now means for this point: how hard you'd have to brake to get down to its
      // safe speed by the time you're there
      const vSafe = this.line.v[i0] * (1 - t) + this.line.v[i1] * t;
      let need = 0;
      if (speed > vSafe) need = (speed * speed - vSafe * vSafe) / (2 * Math.max(dist, 1)) / this.brake;
      // 0 = fine (blue), ~0.45 = ease off (yellow), 0.85+ = brake now (red)
      const h = Math.max(0, Math.min(1.2, need));
      this.heat[c] += (h - this.heat[c]) * k;
      const hh = this.heat[c];
      if (hh < 0.3) this.col.copy(BLUE);
      else if (hh < 0.6) this.col.copy(BLUE).lerp(YELLOW, (hh - 0.3) / 0.3);
      else this.col.copy(YELLOW).lerp(RED, Math.min(1, (hh - 0.6) / 0.3));
      // braking only: just the yellow and red stretches
      let vis = 1;
      if (this.mode === 'braking') vis = Math.min(1, Math.max(0, (hh - 0.35) / 0.15));
      // fade the last few out, and shrink them in at the very front
      const fade = Math.min(1, (COUNT - c) / 10) * Math.min(1, dist / 8);
      const sz = vis * fade;
      this.col.multiplyScalar(0.25 + 0.75 * Math.min(1, fade * 1.4));
      const y = this.world.heightAt(x, z) + 0.06;
      this.p.set(x, y, z);
      this.q.setFromAxisAngle(this.up, yaw);
      this.sc.set(sz, 1, sz);
      this.m4.compose(this.p, this.q, this.sc);
      this.mesh.setMatrixAt(c, this.m4);
      this.mesh.setColorAt(c, this.col);
      if (sz > 0.01) shown++;
    }
    this.mesh.count = COUNT;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
    this.mesh.visible = shown > 0;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

/** a Forza-style chevron: a solid arrowhead pointing forward with a soft edge */
function chevronTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 128, 128);
  g.shadowColor = 'rgba(255,255,255,0.9)';
  g.shadowBlur = 6;
  g.fillStyle = '#ffffff';
  // pointing to -y in the canvas = forward (+z) after the plane's rotation
  g.beginPath();
  g.moveTo(64, 8);
  g.lineTo(120, 64);
  g.lineTo(120, 112);
  g.lineTo(64, 60);
  g.lineTo(8, 112);
  g.lineTo(8, 64);
  g.closePath();
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
