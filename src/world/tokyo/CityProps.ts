// ─────────────────────────────────────────────────────────────────────────────
// Phase 10A: Tokyo's street props. city/props.js (tools/city/place_props.py) lists, chunk by chunk,
// every vending machine, parked bicycle, crate, bin, bag, lantern, air-con unit, utility box, cone,
// road sign and concrete utility pole (with the wires between poles). Each kind of prop is one
// instanced mesh, refilled with the props near the camera as it moves; the poles reach further.
// Their look: one texture array for all of them (colour; alpha 0 cut out, 128 solid, 255 glows at
// night) and one for normals and roughness. Poles, vending machines and the bigger boxes are solid.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { PROP_LIB } from './propLib.data';
import { arrayFromStrip } from './cityV2';
import { groundUniforms } from '../../fx/Reflections';

const CH = 512;
/** how far each kind is drawn (m) */
const NEAR = 230;
const FAR = 520;
const POLE = new Set(['epole', 'epole_tr']);
/** collision radius by kind (0: you drive through it, like a cone or a bag) */
const SOLID: Record<string, number> = { epole: 0.24, epole_tr: 0.24, vending: 0.55, ubox1: 0.3, ubox2: 0.45, sign_blue: 0.06, sign_stop: 0.06, barrier: 0.7, bin: 0.32 };
/** bicycles and vending machines get a colour of their own (only where the texture says so) */
const TINTS = [0x2a2a2e, 0xb8babd, 0x9a1f24, 0x1d3f8a, 0x2f6b3a, 0xd8d4c8];
const VEND = [0xc8202a, 0x1d4fa8, 0xf2f2f0, 0x2a8a4a];

function b64(s: string): Uint8Array {
  const bin = atob(s);
  const a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return a;
}
function half(h: number): number {
  const s = (h & 0x8000) >> 15;
  const e = (h & 0x7c00) >> 10;
  const f = h & 0x03ff;
  const v = e === 0 ? f * 2 ** -24 : e === 31 ? (f ? NaN : Infinity) : (1 + f / 1024) * 2 ** (e - 15);
  return s ? -v : v;
}
function halves(s: string): Float32Array {
  const u = new Uint16Array(b64(s).buffer);
  const o = new Float32Array(u.length);
  for (let i = 0; i < u.length; i++) o[i] = half(u[i]);
  return o;
}

type ChunkProps = { t: Uint8Array; p: Float32Array; yaw: Float32Array; v: Uint8Array; wires: Uint16Array };

export class CityProps {
  readonly group = new THREE.Group();
  private types: string[] = [];
  private data = new Map<string, ChunkProps>();
  private meshes: THREE.InstancedMesh[] = [];
  private mats: THREE.MeshStandardMaterial[] = [];
  private geos: THREE.BufferGeometry[] = [];
  private u = { uPCol: { value: null as THREE.Texture | null }, uPNrm: { value: null as THREE.Texture | null } };
  private wires = new Map<string, THREE.LineSegments>();
  private wireMat = new THREE.LineBasicMaterial({ color: 0x141414 });
  private lastX = 1e9;
  private lastZ = 1e9;
  private dirty = true;
  private sig = 0;
  private nKeys = -1;
  /** solid props per chunk, in 16 m cells: x z r */
  private solids = new Map<string, { c: Float32Array; start: Int32Array; list: Int32Array }>();
  ready = false;

  constructor(
    scene: THREE.Scene,
    private cityU: { uNight: { value: number }; uSigns: { value: number } },
    base: string,
  ) {
    scene.add(this.group);
    arrayFromStrip('tk-props-col', (t) => ((this.u.uPCol.value = t), this.mats.forEach((m) => (m.needsUpdate = true))));
    arrayFromStrip('tk-props-nrm', (t) => (this.u.uPNrm.value = t));
    (window as unknown as { __apexProps?: unknown }).__apexProps = (types: string[], s: string) => this.arrive(types, s);
    const sc = document.createElement('script');
    sc.src = `${base}props.js`;
    sc.async = true;
    sc.onload = sc.onerror = () => sc.remove();
    document.head.appendChild(sc);
  }

  private async arrive(types: string[], s: string): Promise<void> {
    this.types = types;
    const st = new Blob([b64(s) as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
    const buf = await new Response(st).arrayBuffer();
    const dv = new DataView(buf);
    let o = 0;
    while (o < buf.byteLength) {
      const cx = dv.getInt16(o, true);
      const cz = dv.getInt16(o + 2, true);
      const n = dv.getUint16(o + 4, true);
      const nw = dv.getUint16(o + 6, true);
      o += 8;
      const c: ChunkProps = { t: new Uint8Array(n), p: new Float32Array(n * 3), yaw: new Float32Array(n), v: new Uint8Array(n), wires: new Uint16Array(nw * 2) };
      for (let i = 0; i < n; i++) {
        c.t[i] = dv.getUint8(o);
        c.p[i * 3] = dv.getInt16(o + 1, true) / 32 + cx * CH;
        c.p[i * 3 + 1] = dv.getInt16(o + 3, true) / 32;
        c.p[i * 3 + 2] = dv.getInt16(o + 5, true) / 32 + cz * CH;
        c.yaw[i] = (dv.getUint8(o + 7) / 256) * Math.PI * 2;
        c.v[i] = dv.getUint8(o + 8);
        o += 9;
      }
      for (let i = 0; i < nw * 2; i++, o += 2) c.wires[i] = dv.getUint16(o, true);
      this.data.set(`${cx}_${cz}`, c);
      this.makeSolids(`${cx}_${cz}`, c, cx, cz);
    }
    this.buildMeshes();
    this.ready = true;
    this.dirty = true;
  }

  private makeSolids(key: string, c: ChunkProps, cx: number, cz: number): void {
    const NC = CH / 16;
    const cells: number[][] = Array.from({ length: NC * NC }, () => []);
    const cs: number[] = [];
    for (let i = 0; i < c.t.length; i++) {
      const r = SOLID[this.types[c.t[i]]];
      if (!r) continue;
      const x = c.p[i * 3];
      const z = c.p[i * 3 + 2];
      const k = cs.length / 3;
      cs.push(x, z, r);
      const a = Math.min(NC - 1, Math.max(0, Math.floor((x - cx * CH) / 16)));
      const b = Math.min(NC - 1, Math.max(0, Math.floor((z - cz * CH) / 16)));
      for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) if (a + da >= 0 && a + da < NC && b + db >= 0 && b + db < NC) cells[(b + db) * NC + a + da].push(k);
    }
    const start = new Int32Array(NC * NC + 1);
    let t = 0;
    for (let i = 0; i < NC * NC; i++) ((start[i] = t), (t += cells[i].length));
    start[NC * NC] = t;
    const list = new Int32Array(t);
    let k = 0;
    for (const cl of cells) for (const i of cl) list[k++] = i;
    this.solids.set(key, { c: new Float32Array(cs), start, list });
  }

  /** circle (x, z, r) against the solid props nearby (like CityView's walls) */
  collide(x: number, z: number, r: number, cb: (nx: number, nz: number, pen: number, px: number, pz: number) => void): void {
    const cx = Math.floor(x / CH);
    const cz = Math.floor(z / CH);
    const s = this.solids.get(`${cx}_${cz}`);
    if (!s) return;
    const NC = CH / 16;
    const a = Math.min(NC - 1, Math.max(0, Math.floor((x - cx * CH) / 16)));
    const b = Math.min(NC - 1, Math.max(0, Math.floor((z - cz * CH) / 16)));
    const cell = b * NC + a;
    for (let k = s.start[cell]; k < s.start[cell + 1]; k++) {
      const i = s.list[k] * 3;
      const dx = x - s.c[i];
      const dz = z - s.c[i + 1];
      const rr = r + s.c[i + 2];
      const d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr || d2 < 1e-8) continue;
      const d = Math.sqrt(d2);
      cb(dx / d, dz / d, rr - d, s.c[i] + (dx / d) * s.c[i + 2], s.c[i + 1] + (dz / d) * s.c[i + 2]);
    }
  }

  private buildMeshes(): void {
    PROP_LIB.forEach((pm, layer) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b64(pm.P).buffer), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(halves(pm.N), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(halves(pm.U), 2));
      const ib = b64(pm.I);
      g.setIndex(new THREE.BufferAttribute(pm.i32 ? new Uint32Array(ib.buffer) : new Uint16Array(ib.buffer), 1));
      g.computeBoundingSphere();
      const mat = this.material(layer, pm.name);
      const im = new THREE.InstancedMesh(g, mat, 16);
      im.count = 0;
      im.frustumCulled = false;
      im.receiveShadow = true;
      im.castShadow = POLE.has(pm.name) || pm.name === 'vending';
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(16 * 3).fill(1), 3);
      im.name = pm.name;
      this.group.add(im);
      this.meshes.push(im);
      this.mats.push(mat);
      this.geos.push(g);
    });
  }

  private material(layer: number, name: string): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: name === 'bike' || name === 'sign_blue' ? 0.3 : 0.05, side: THREE.DoubleSide });
    // where on the texture the instance colour applies (bike frame, vending machine side), u0 v0 u1 v1
    const tint = name === 'bike' ? [0.5, 0.0, 1.0, 0.5] : name === 'vending' ? [0.75, 0, 1, 1] : [2, 2, 2, 2];
    mat.customProgramCacheKey = () => 'tk-prop';
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.uniforms.uLayer = { value: layer };
      sh.uniforms.uTintRect = { value: new THREE.Vector4(...tint) };
      sh.uniforms.uNight = this.cityU.uNight;
      sh.uniforms.uSigns = this.cityU.uSigns;
      sh.uniforms.uWet = groundUniforms.uWet;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vPU;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPU = uv;');
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform highp sampler2DArray uPCol;
uniform highp sampler2DArray uPNrm;
uniform float uLayer;
uniform vec4 uTintRect;
uniform float uNight;
uniform float uSigns;
uniform float uWet;
varying vec2 vPU;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
vec2 puv = vec2(vPU.x, 1.0 - vPU.y);
vec4 pc = texture(uPCol, vec3(puv, uLayer));
if (pc.a < 0.25) discard;
vec3 palb = pow(pc.rgb, vec3(2.2));
#ifdef USE_INSTANCING_COLOR
if (vPU.x > uTintRect.x && vPU.x < uTintRect.z && vPU.y > uTintRect.y && vPU.y < uTintRect.w) palb *= vColor * 1.6;
#endif
float pglow = smoothstep(0.7, 0.95, pc.a);
diffuseColor.rgb = palb * mix(1.0, 0.78, uWet);
vec4 pn = texture(uPNrm, vec3(puv, uLayer));`,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(pn.a, pn.a * 0.45, uWet);')
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
{
  vec3 mapN = pn.xyz * 2.0 - 1.0;
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 st0 = dFdx(vPU), st1 = dFdy(vPU);
  vec3 N = normal;
  vec3 q1p = cross(q1, N), q0p = cross(N, q0);
  vec3 T = q1p * st0.x + q0p * st1.x;
  vec3 B = q1p * st0.y + q0p * st1.y;
  float det = max(dot(T, T), dot(B, B));
  float sc = det == 0.0 ? 0.0 : inversesqrt(det);
  normal = normalize(T * (mapN.x * sc) + B * (mapN.y * sc) + N * mapN.z);
}`,
        )
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += palb * pglow * (0.25 + 1.4 * uNight) * max(uSigns, 0.6);');
    };
    return mat;
  }

  /** per frame: refill the instances near (x, z) when the camera has moved; wires for loaded chunks */
  update(x: number, z: number, loaded: Iterable<string>, visible: boolean): void {
    this.group.visible = visible;
    if (!this.ready) return;
    const keys = new Set(loaded);
    // a chunk came or went: fill again
    let sig = 0;
    for (const k of keys) sig = (sig * 31 + k.length * 7 + k.charCodeAt(0) + k.charCodeAt(k.length - 1) * 13) | 0;
    if (sig !== this.sig || keys.size !== this.nKeys) {
      this.sig = sig;
      this.nKeys = keys.size;
      this.dirty = true;
    }
    // wires
    for (const [k, l] of this.wires)
      if (!keys.has(k)) {
        this.group.remove(l);
        l.geometry.dispose();
        this.wires.delete(k);
        this.dirty = true;
      }
    for (const k of keys)
      if (!this.wires.has(k) && this.data.has(k)) {
        const l = this.makeWires(this.data.get(k)!);
        if (l) {
          this.wires.set(k, l);
          this.group.add(l);
        }
      }
    if (!this.dirty && (x - this.lastX) ** 2 + (z - this.lastZ) ** 2 < 25 * 25) return;
    this.dirty = false;
    this.lastX = x;
    this.lastZ = z;
    const counts = new Array(this.meshes.length).fill(0);
    const pick: number[][] = this.meshes.map(() => []);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    // gather (chunk, index) of every prop in range, by kind
    const near: [ChunkProps, number][][] = this.meshes.map(() => []);
    for (const k of keys) {
      const c = this.data.get(k);
      if (!c) continue;
      for (let i = 0; i < c.t.length; i++) {
        const dx = c.p[i * 3] - x;
        const dz = c.p[i * 3 + 2] - z;
        const R = POLE.has(this.types[c.t[i]]) ? FAR : NEAR;
        if (dx * dx + dz * dz < R * R) near[c.t[i]].push([c, i]);
      }
    }
    void pick;
    near.forEach((list, t) => {
      let im = this.meshes[t];
      if (!im) return;
      if (list.length > im.instanceMatrix.count) {
        // grow (half again, so it doesn't happen often)
        const cap = Math.ceil(list.length * 1.5);
        const n = new THREE.InstancedMesh(im.geometry, im.material, cap);
        n.frustumCulled = false;
        n.receiveShadow = im.receiveShadow;
        n.castShadow = im.castShadow;
        n.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
        n.name = im.name;
        this.group.remove(im);
        im.dispose();
        this.group.add(n);
        this.meshes[t] = n;
        im = n;
      }
      const name = this.types[t];
      for (const [c, i] of list) {
        p.set(c.p[i * 3], c.p[i * 3 + 1], c.p[i * 3 + 2]);
        q.setFromAxisAngle(up, c.yaw[i]);
        im.setMatrixAt(counts[t], m4.compose(p, q, one));
        col.set(name === 'vending' ? VEND[c.v[i] % VEND.length] : name === 'bike' ? TINTS[c.v[i] % TINTS.length] : 0xffffff);
        im.setColorAt(counts[t], col);
        counts[t]++;
      }
      im.count = counts[t];
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    });
  }

  /** the wires between a chunk's poles: three on the top arm, two lower, a thick cable below (sagging) */
  private makeWires(c: ChunkProps): THREE.LineSegments | null {
    if (!c.wires.length) return null;
    const pts: number[] = [];
    const ATT = [
      [-0.83, 10.32],
      [0, 10.32],
      [0.83, 10.32],
      [-0.58, 9.22],
      [0.58, 9.22],
      [0.0, 7.2],
    ];
    const SEG = 10;
    for (let w = 0; w < c.wires.length; w += 2) {
      const a = c.wires[w];
      const b = c.wires[w + 1];
      if (a >= c.t.length || b >= c.t.length) continue;
      const A = [c.p[a * 3], c.p[a * 3 + 1], c.p[a * 3 + 2]];
      const B = [c.p[b * 3], c.p[b * 3 + 1], c.p[b * 3 + 2]];
      const ya = c.yaw[a];
      const yb = c.yaw[b];
      const L = Math.hypot(B[0] - A[0], B[2] - A[2]);
      for (const [ox, oy] of ATT) {
        // the arm points along each pole's own x axis; join the ends on the same side
        const sa = Math.cos(ya) * Math.cos(yb) + Math.sin(ya) * Math.sin(yb) < 0 ? -1 : 1;
        const pa = [A[0] + Math.cos(ya) * ox, A[1] + oy, A[2] - Math.sin(ya) * ox];
        const pb = [B[0] + Math.cos(yb) * ox * sa, B[1] + oy, B[2] - Math.sin(yb) * ox * sa];
        const sag = L * (oy < 8 ? 0.035 : 0.022);
        let prev = pa;
        for (let s = 1; s <= SEG; s++) {
          const t = s / SEG;
          const cur = [pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t - 4 * sag * t * (1 - t), pa[2] + (pb[2] - pa[2]) * t];
          pts.push(...prev, ...cur);
          prev = cur;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const l = new THREE.LineSegments(g, this.wireMat);
    l.frustumCulled = false;
    return l;
  }
}
