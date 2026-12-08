// ─────────────────────────────────────────────────────────────────────────────
// Tokyo (7B): draws the city, streaming 512 m chunks round the camera. Each chunk is a script
// (city/c_<cx>_<cz>.js, made by tools/city/game_city.py) so it loads from a local folder too:
//   ground (land and roads, cut to fit), PLATEAU buildings with their photo textures packed in one
//   atlas, plain buildings, trees, building walls (collision) and the shadows Blender baked.
// Chunks are built one per frame (no stalls), dropped again when far behind.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import type { WorldData } from '../WorldData';
import { TOKYO_CHUNK, TOKYO_CHUNKS } from './data';
import { tokyoB64 } from './venue';
import { assetUrl } from '../../ui/art';

const CH = TOKYO_CHUNK;
const LOAD_R = 950;
const DROP_R = 1350;
const CELL = 16;
const NC = CH / CELL;

interface Walls {
  segs: Float32Array; // x1 z1 x2 z2 (world)
  start: Int32Array; // per cell
  list: Int32Array;
}
interface Chunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  walls: Walls | null;
  disposables: { dispose(): void }[];
}
type Raw = { id: string; meta: { cx: number; cz: number; parts: [string, string, number][] }; geo: string; atlas: string; ao: string };

const DT: Record<string, { new (b: ArrayBuffer): ArrayLike<number> & { byteLength: number }; BYTES_PER_ELEMENT: number }> = {
  int16: Int16Array,
  uint16: Uint16Array,
  uint32: Uint32Array,
  uint8: Uint8Array,
} as never;

export class CityView {
  readonly group = new THREE.Group();
  readonly groundMat: THREE.MeshStandardMaterial;
  readonly buildMat: THREE.MeshStandardMaterial;
  readonly plainMat: THREE.MeshStandardMaterial;
  readonly treeMat: THREE.MeshStandardMaterial;
  private chunks = new Map<string, Chunk>();
  private loading = new Set<string>();
  private queue: Raw[] = [];
  private avail = new Set(TOKYO_CHUNKS.map(([x, z]) => `${x}_${z}`));
  private treeGeo: THREE.BufferGeometry;
  private loader = new THREE.TextureLoader();
  private roadTex: THREE.Texture;
  /** where chunk scripts are (next to the page) */
  base = 'city/';
  lastX = 0;
  lastZ = 0;

  constructor(
    private scene: THREE.Scene,
    private world: WorldData,
  ) {
    (window as unknown as { __apexCityView: CityView }).__apexCityView = this; // for the test tools
    this.roadTex = this.loader.load(assetUrl('ph-road-col'));
    this.roadTex.colorSpace = THREE.SRGBColorSpace;
    this.roadTex.wrapS = this.roadTex.wrapT = THREE.RepeatWrapping;
    this.roadTex.anisotropy = 8;
    this.groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.roadTex, roughness: 0.85, metalness: 0 });
    this.buildMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.05, flatShading: true });
    this.plainMat = new THREE.MeshStandardMaterial({ color: 0xb8b4ac, roughness: 0.85, flatShading: true });
    this.treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
    // a small street tree: trunk and a round crown (vertex colours), 1 unit = scale 1
    const trunk = new THREE.CylinderGeometry(0.12, 0.16, 2.6, 6).translate(0, 1.3, 0);
    const crown = new THREE.IcosahedronGeometry(1.6, 0).scale(1, 1.15, 1).translate(0, 3.6, 0);
    const paint = (g: THREE.BufferGeometry, c: THREE.Color) => {
      const n = g.attributes.position.count;
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
      return g.toNonIndexed();
    };
    const parts = [paint(trunk, new THREE.Color(0x4a3a2c)), paint(crown, new THREE.Color(0x3d5a2a))];
    this.treeGeo = mergeSimple(parts);
    scene.add(this.group);
    // the city's buildings are walls for every car
    world.extraCollide = (x, z, r, cb) => this.collide(x, z, r, cb);
    (window as unknown as { __apexCity?: unknown }).__apexCity = (id: string, meta: Raw['meta'], geo: string, atlas: string, ao: string) => {
      this.loading.delete(id);
      this.queue.push({ id, meta, geo, atlas, ao });
    };
  }

  /** per frame, with the camera (or player) position */
  update(x: number, z: number): void {
    this.lastX = x;
    this.lastZ = z;
    // build at most one waiting chunk per frame
    const r = this.queue.shift();
    if (r) this.build(r);
    // drop far chunks
    for (const [k, c] of this.chunks) {
      const dx = (c.cx + 0.5) * CH - x;
      const dz = (c.cz + 0.5) * CH - z;
      if (dx * dx + dz * dz > DROP_R * DROP_R) this.drop(k);
    }
    // ask for the nearest missing chunk (two at a time)
    if (this.loading.size >= 2) return;
    const ix = Math.floor(x / CH);
    const iz = Math.floor(z / CH);
    let best: string | null = null;
    let bd = LOAD_R * LOAD_R;
    const R = Math.ceil(LOAD_R / CH) + 1;
    for (let a = ix - R; a <= ix + R; a++) {
      for (let b = iz - R; b <= iz + R; b++) {
        const k = `${a}_${b}`;
        if (!this.avail.has(k) || this.chunks.has(k) || this.loading.has(k) || this.queue.some((q) => q.id === k)) continue;
        const dx = Math.max(Math.abs((a + 0.5) * CH - x) - CH / 2, 0);
        const dz = Math.max(Math.abs((b + 0.5) * CH - z) - CH / 2, 0);
        const d = dx * dx + dz * dz;
        if (d < bd) {
          bd = d;
          best = k;
        }
      }
    }
    if (best) this.request(best);
  }

  /** true once the chunks round (x, z) are in (the race waits for them at the start) */
  ready(x: number, z: number): boolean {
    const k = `${Math.floor(x / CH)}_${Math.floor(z / CH)}`;
    return !this.avail.has(k) || this.chunks.has(k);
  }

  private request(k: string): void {
    this.loading.add(k);
    const s = document.createElement('script');
    s.src = `${this.base}c_${k}.js`;
    s.async = true;
    s.onload = () => s.remove();
    s.onerror = () => {
      s.remove();
      this.loading.delete(k);
      this.avail.delete(k); // not there: don't ask again
    };
    document.head.appendChild(s);
  }

  private drop(k: string): void {
    const c = this.chunks.get(k);
    if (!c) return;
    this.group.remove(c.group);
    for (const d of c.disposables) d.dispose();
    this.chunks.delete(k);
  }

  private build(raw: Raw): void {
    const { cx, cz } = raw.meta;
    const ox = cx * CH;
    const oz = cz * CH;
    const bytes = tokyoB64(raw.geo);
    const parts: Record<string, ArrayLike<number>> = {};
    let off = 0;
    for (const [name, dt, n] of raw.meta.parts) {
      const T = DT[dt];
      const len = n * T.BYTES_PER_ELEMENT;
      parts[name] = new T((bytes.buffer as ArrayBuffer).slice(bytes.byteOffset + off, bytes.byteOffset + off + len));
      off += len;
    }
    const grp = new THREE.Group();
    const disp: { dispose(): void }[] = [];
    const pos = (q: ArrayLike<number>) => {
      const a = new Float32Array(q.length);
      for (let i = 0; i < q.length; i += 3) {
        a[i] = q[i] / 32 + ox;
        a[i + 1] = q[i + 1] / 32;
        a[i + 2] = q[i + 2] / 32 + oz;
      }
      return a;
    };
    const index = (g: THREE.BufferGeometry, I: ArrayLike<number>) => g.setIndex(new THREE.BufferAttribute(I as Uint16Array | Uint32Array, 1));

    // ground: land (paved / green) and roads, the photo asphalt as detail, the baked shadows
    let aoTex: THREE.Texture | null = null;
    if (raw.ao) {
      aoTex = this.loader.load('data:image/jpeg;base64,' + raw.ao);
      aoTex.channel = 1;
      disp.push(aoTex);
    }
    if (parts.gP) {
      const P = pos(parts.gP);
      const n = P.length / 3;
      const K = parts.gX;
      const col = new Float32Array(n * 3);
      const uv = new Float32Array(n * 2);
      const uv1 = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const k = K ? K[i] : 0;
        const c = k === 1 ? [0.36, 0.36, 0.37] : k === 2 ? [0.34, 0.46, 0.24] : [0.78, 0.76, 0.72];
        col.set(c, i * 3);
        uv[i * 2] = P[i * 3] / 3;
        uv[i * 2 + 1] = P[i * 3 + 2] / 3;
        uv1[i * 2] = (P[i * 3] - ox) / CH;
        uv1[i * 2 + 1] = (P[i * 3 + 2] - oz) / CH;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
      index(g, parts.gI);
      g.computeVertexNormals();
      let mat = this.groundMat;
      if (aoTex) {
        mat = this.groundMat.clone();
        mat.aoMap = aoTex;
        mat.aoMapIntensity = 1;
        disp.push(mat);
      }
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      grp.add(m);
      disp.push(g);
    }
    // PLATEAU buildings with their photo atlas
    if (parts.bP && raw.atlas) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos(parts.bP), 3));
      const U = parts.bX;
      const uv = new Float32Array(U.length);
      for (let i = 0; i < U.length; i++) uv[i] = U[i] / 65535;
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      index(g, parts.bI);
      const t = this.loader.load('data:image/jpeg;base64,' + raw.atlas);
      t.flipY = false;
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      const mat = this.buildMat.clone();
      mat.map = t;
      const m = new THREE.Mesh(g, mat);
      // no real-time shadows from whole 512 m chunks (the ground shadows are baked): far cheaper
      m.receiveShadow = true;
      grp.add(m);
      disp.push(g, t, mat);
    }
    // plain buildings
    if (parts.oP) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos(parts.oP), 3));
      index(g, parts.oI);
      const m = new THREE.Mesh(g, this.plainMat);
      m.receiveShadow = true;
      grp.add(m);
      disp.push(g);
    }
    // trees
    if (parts.tP) {
      const T = parts.tP;
      const n = T.length / 4;
      const im = new THREE.InstancedMesh(this.treeGeo, this.treeMat, n);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const s = new THREE.Vector3();
      const p = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        const sc = Math.max(0.6, T[i * 4 + 3] / 100) * 1.2;
        p.set(T[i * 4] / 32 + ox, T[i * 4 + 1] / 32, T[i * 4 + 2] / 32 + oz);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 2.39);
        s.setScalar(sc);
        im.setMatrixAt(i, m4.compose(p, q, s));
      }
      grp.add(im);
      disp.push({ dispose: () => im.dispose() });
    }
    // walls (collision): segments in a 16 m grid
    let walls: Walls | null = null;
    if (parts.w) {
      const Wq = parts.w;
      const ns = Wq.length / 4;
      const segs = new Float32Array(ns * 4);
      for (let i = 0; i < ns; i++) {
        segs[i * 4] = Wq[i * 4] / 32 + ox;
        segs[i * 4 + 1] = Wq[i * 4 + 1] / 32 + oz;
        segs[i * 4 + 2] = Wq[i * 4 + 2] / 32 + ox;
        segs[i * 4 + 3] = Wq[i * 4 + 3] / 32 + oz;
      }
      const cells: number[][] = Array.from({ length: NC * NC }, () => []);
      for (let i = 0; i < ns; i++) {
        const x0 = Math.min(segs[i * 4], segs[i * 4 + 2]) - ox - 2;
        const x1 = Math.max(segs[i * 4], segs[i * 4 + 2]) - ox + 2;
        const z0 = Math.min(segs[i * 4 + 1], segs[i * 4 + 3]) - oz - 2;
        const z1 = Math.max(segs[i * 4 + 1], segs[i * 4 + 3]) - oz + 2;
        for (let a = Math.max(0, Math.floor(x0 / CELL)); a <= Math.min(NC - 1, Math.floor(x1 / CELL)); a++)
          for (let b = Math.max(0, Math.floor(z0 / CELL)); b <= Math.min(NC - 1, Math.floor(z1 / CELL)); b++) cells[b * NC + a].push(i);
      }
      const start = new Int32Array(NC * NC + 1);
      let tot = 0;
      for (let c = 0; c < NC * NC; c++) {
        start[c] = tot;
        tot += cells[c].length;
      }
      start[NC * NC] = tot;
      const list = new Int32Array(tot);
      let k = 0;
      for (const c of cells) for (const i of c) list[k++] = i;
      walls = { segs, start, list };
    }
    this.group.add(grp);
    this.chunks.set(raw.id, { key: raw.id, cx, cz, group: grp, walls, disposables: disp });
  }

  /** circle (x, z, r) against the loaded buildings' walls */
  private collide(x: number, z: number, r: number, cb: (nx: number, nz: number, pen: number, px: number, pz: number) => void): void {
    const c = this.chunks.get(`${Math.floor(x / CH)}_${Math.floor(z / CH)}`);
    if (!c || !c.walls) return;
    const W = c.walls;
    const lx = x - c.cx * CH;
    const lz = z - c.cz * CH;
    const a = Math.min(NC - 1, Math.max(0, Math.floor(lx / CELL)));
    const b = Math.min(NC - 1, Math.max(0, Math.floor(lz / CELL)));
    const cell = b * NC + a;
    for (let k = W.start[cell]; k < W.start[cell + 1]; k++) {
      const i = W.list[k] * 4;
      const x1 = W.segs[i];
      const z1 = W.segs[i + 1];
      const dx = W.segs[i + 2] - x1;
      const dz = W.segs[i + 3] - z1;
      const L2 = dx * dx + dz * dz;
      if (L2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / L2));
      const px = x1 + dx * t;
      const pz = z1 + dz * t;
      const ex = x - px;
      const ez = z - pz;
      const d2 = ex * ex + ez * ez;
      if (d2 >= r * r) continue;
      const d = Math.sqrt(d2);
      let nx: number;
      let nz: number;
      if (d > 1e-4) {
        nx = ex / d;
        nz = ez / d;
      } else {
        const L = Math.sqrt(L2);
        nx = -dz / L;
        nz = dx / L;
      }
      cb(nx, nz, r - d, px, pz);
    }
  }
}

function mergeSimple(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0;
  for (const g of gs) n += g.attributes.position.count;
  const P = new Float32Array(n * 3);
  const C = new Float32Array(n * 3);
  let o = 0;
  for (const g of gs) {
    P.set(g.attributes.position.array as Float32Array, o * 3);
    C.set(g.attributes.color.array as Float32Array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('color', new THREE.BufferAttribute(C, 3));
  out.computeVertexNormals();
  return out;
}
