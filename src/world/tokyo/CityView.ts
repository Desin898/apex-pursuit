// ─────────────────────────────────────────────────────────────────────────────
// Tokyo (7B): draws the city, streaming 512 m chunks round the camera. Each chunk is a script
// (city/c_<cx>_<cz>.js, made by tools/city/game_city.py) so it loads from a local folder too:
//   ground (land and roads, cut to fit), PLATEAU buildings with their photo textures packed in one
//   atlas, plain buildings, trees, building walls (collision) and the shadows Blender baked.
// Chunks are built one per frame (no stalls), dropped again when far behind.
// 7C: the 2025 PLATEAU buildings in a sharper WebP atlas, the sky light baked on every building
//   vertex, PLATEAU's bridges and decks for the elevated roads, street lamps, and at night lit
//   windows (by each building's floors and use) and neon on the shops — all in the shader below.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import type { WorldData } from '../WorldData';
import { TOKYO_CHUNK, TOKYO_CHUNKS } from './data';
import { tokyoB64 } from './venue';
import { assetUrl } from '../../ui/art';
import { groundUniforms, patchGround, unpatchGround } from '../../fx/Reflections';
import { buildV2, loadFacadeTextures, v2Material, type V2Meta } from './cityV2';
import { Traffic } from './Traffic';
import { CityProps } from './CityProps';

const CH = TOKYO_CHUNK;
const LOAD_R = 950;
const DROP_R = 1350;
const CELL = 16;
const NC = CH / CELL;
/** 9C: how near a chunk must be for its balconies, ledges and rooftop units to be drawn */
const DETAIL_R = 320;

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
  /** 9C: the small details (balconies, ledges, rooftop units), drawn only near the camera */
  detail?: THREE.Mesh | null;
}
type Meta = { cx: number; cz: number; parts: [string, string, number][]; atlas?: string; gz?: number; v2?: V2Meta | null; gl?: number };
/** a chunk ready to build: geometry bytes, and the atlas and shadow images as URLs ('' = none) */
type Raw = { id: string; meta: Meta; geo: Uint8Array; atlas: string; ao: string; urls: string[] };

async function inflate(b: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** 9C: a chunk file packed byte for byte in a PNG's RGB pixels ('APX1', length, bytes) */
async function fetchPng(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw r.status;
  const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(bmp, 0, 0);
  const n = bmp.width * bmp.height;
  const px = x.getImageData(0, 0, bmp.width, bmp.height).data;
  bmp.close();
  const out = new Uint8Array(n * 3);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    out[i * 3] = px[j];
    out[i * 3 + 1] = px[j + 1];
    out[i * 3 + 2] = px[j + 2];
  }
  if (out[0] !== 65 || out[1] !== 80 || out[2] !== 88 || out[3] !== 49) throw new Error('not a city chunk');
  const len = out[4] | (out[5] << 8) | (out[6] << 16) | (out[7] << 24);
  return out.buffer.slice(8, 8 + len);
}

const DT: Record<string, { new (b: ArrayBuffer): ArrayLike<number> & { byteLength: number }; BYTES_PER_ELEMENT: number }> = {
  int16: Int16Array,
  uint16: Uint16Array,
  int8: Int8Array,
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
  /** 7C: shared uniforms of the city shader */
  readonly u = { uNight: { value: 0 }, uSigns: { value: 0.5 }, uWin: { value: 0 } };
  readonly lampMat: THREE.MeshStandardMaterial;
  /** 7E: road markings, traffic signals */
  private markMat: THREE.MeshStandardMaterial;
  private sigGeo: THREE.BufferGeometry;
  private sigLampGeo: THREE.BufferGeometry;
  private sigLampMat: THREE.MeshBasicMaterial;
  /** 10B: some chunk has the baked ground light (the old lamp pools are then not drawn) */
  private hasGL = false;
  private signals: { id: string; lamps: THREE.InstancedMesh; axis: number[] }[] = [];
  /** 7E: lamp glow (halo sprites and light cones) */
  readonly glowU = { uGlow: { value: 0 }, uCone: { value: 0 }, uConeT: { value: 0 } };
  private haloMat = haloMaterial(this.glowU);
  private coneMat = coneMaterial(this.glowU);
  private coneGeo = new THREE.CylinderGeometry(0.18, 3.4, 7.0, 20, 1, true).translate(0, 3.6, 1.75);
  /** 7E: the lamp heads of every loaded chunk */
  private lampHeads = new Map<string, THREE.Vector3[]>();
  private nearBuf: { p: THREE.Vector3; d: number }[] = [];
  /** the n street lamps nearest (x, z) */
  nearLamps(x: number, z: number, n: number): THREE.Vector3[] {
    const b = this.nearBuf;
    b.length = 0;
    for (const hs of this.lampHeads.values())
      for (const p of hs) {
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < 120 * 120) b.push({ p, d });
      }
    b.sort((u, v) => u.d - v.d);
    return b.slice(0, n).map((e) => e.p);
  }
  private sigPhase = -1;
  readonly lampHeadMat: THREE.MeshStandardMaterial;
  private lampGeo: THREE.BufferGeometry;
  private lampHeadGeo: THREE.BufferGeometry;
  private poolMat: THREE.MeshBasicMaterial;
  private poolGeo: THREE.BufferGeometry;
  /** 7C: the binary chunk files aren't there (a host that serves only the scripts) */
  private noBin = false;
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
    // (both sides: the decks and piers PLATEAU has no model of are thin walls seen from below too)
    this.plainMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true, side: THREE.DoubleSide });
    cityShader(this.buildMat, this.u, false);
    cityShader(this.plainMat, this.u, true);
    // street lamps: a grey pole with an arm, and a head that glows (Environment sets how much)
    this.lampMat = new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.6, metalness: 0.4 });
    this.lampHeadMat = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffe6c0, emissiveIntensity: 0 });
    const pole = new THREE.CylinderGeometry(0.07, 0.1, 7.4, 6).translate(0, 3.7, 0);
    const arm = new THREE.BoxGeometry(0.08, 0.08, 1.8).translate(0, 7.3, 0.85);
    this.lampGeo = mergeGeo([pole, arm]);
    this.lampHeadGeo = new THREE.BoxGeometry(0.34, 0.12, 0.7).translate(0, 7.22, 1.75);
    // the light each lamp lays on the street (night)
    this.poolMat = new THREE.MeshBasicMaterial({ map: poolTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0x000000, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.poolGeo = new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2).translate(0, 0.12, 1.9);
    // 7E: road paint (a little worn, wet with the road), traffic signals
    this.markMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide });
    markWear(this.markMat);
    patchGround(this.markMat, true, 'mark');
    {
      const pole = new THREE.CylinderGeometry(0.1, 0.12, 5.6, 8).translate(0, 2.8, 0);
      const arm = new THREE.CylinderGeometry(0.07, 0.07, 4.2, 6).rotateX(Math.PI / 2).translate(0, 5.4, 2.1);
      const head = new THREE.BoxGeometry(1.25, 0.42, 0.3).translate(0, 5.05, 3.9);
      const visor = new THREE.BoxGeometry(1.3, 0.05, 0.42).translate(0, 5.28, 3.82);
      this.sigGeo = mergeGeo([pole, arm, head, visor]);
      this.sigLampGeo = new THREE.CircleGeometry(0.13, 14).rotateY(Math.PI).translate(0, 5.05, 3.74);
      this.sigLampMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    }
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
    // 7E: a fuller crown: four lobes of different size and shade (zelkova / ginkgo street trees)
    const lobes = [
      [0, 3.7, 0, 1.45, 0x3f5d2b],
      [0.75, 3.25, 0.35, 1.05, 0x4a6a31],
      [-0.6, 3.35, -0.45, 1.1, 0x365225],
      [0.1, 4.45, -0.2, 0.95, 0x55753a],
    ] as const;
    const parts = [paint(trunk, new THREE.Color(0x4a3a2c))];
    void crown;
    for (const [x, y, z, r, c] of lobes) parts.push(paint(new THREE.IcosahedronGeometry(r, 1).scale(1, 1.1, 1).translate(x, y, z), new THREE.Color(c)));
    this.treeGeo = mergeSimple(parts);
    scene.add(this.group);
    loadFacadeTextures();
    // the city's buildings are walls for every car; 10A: and the solid street props
    world.extraCollide = (x, z, r, cb) => {
      this.collide(x, z, r, cb);
      this.props?.collide(x, z, r, cb);
      this.traffic?.collide(x, z, r, cb);
    };
    // a chunk script (opened from a folder on disk) calls this
    (window as unknown as { __apexCity?: unknown }).__apexCity = (id: string, meta: Meta, geo: string, atlas: string, ao: string) => {
      const bytes = tokyoB64(geo);
      const img = (b64: string) => (b64 ? `data:image/${meta.atlas === 'webp' ? 'webp' : 'jpeg'};base64,${b64}` : '');
      this.arrive(id, meta, bytes, img(atlas), ao ? `data:image/jpeg;base64,${ao}` : '', []);
    };
  }

  /** 7E: Google's 3D Tiles are showing: hide our own ground, buildings, paint and trees (lamps,
   *  signals and the walls you hit stay) */
  private backdrop = false;
  setBackdrop(on: boolean): void {
    this.backdrop = on;
    this.group.traverse((o) => {
      if (o.userData.cityPart) o.visible = !on;
    });
  }
  /** which of a chunk's meshes are 'the city itself' (hidden behind Google's tiles) */
  private markParts(grp: THREE.Group): void {
    const keep = new Set<THREE.Material>([this.lampMat, this.lampHeadMat, this.poolMat, this.sigLampMat, this.haloMat, this.coneMat]);
    for (const o of grp.children) {
      const mat = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (!mat || keep.has(mat)) continue;
      o.userData.cityPart = true;
      o.visible = !this.backdrop;
    }
  }

  /** 7C: the time of day's lights (Environment's preset: windows, signs, lamps, pools) */
  setLights(windows: number, signs: number, lamps: number, pools: number, haze = 0): void {
    const night = Math.max(0, Math.min(1, (lamps - 3.0) / 2.6));
    // 7E: the glow round each lamp and the cone of light under it: you see light in the air
    // when the air is wet or hazy, and only once the lamps are on
    this.glowU.uGlow.value = night * (0.45 + 0.8 * haze);
    this.glowU.uCone.value = night * (0.04 + 0.26 * haze);
    this.u.uNight.value = night;
    groundUniforms.uGLNight.value = night;
    this.u.uWin.value = 0.08 + night * 0.62 + Math.max(0, windows - 3.6) * 0.15;
    this.u.uSigns.value = signs;
    this.lampHeadMat.emissiveIntensity = lamps > 3.1 ? lamps * 0.9 : 0.2;
    const pk = this.hasGL ? 0 : Math.max(pools, night * 0.8);
    this.poolMat.color.setRGB(0.9 * pk, 0.72 * pk, 0.5 * pk);
    this.poolMat.visible = pk > 0.02;
  }

  /** 7E: the traffic signals' lights: a 34 s cycle, the two directions taking turns */
  private updateSignals(): void {
    const t = performance.now() / 1000;
    const ph = Math.floor(t * 2);
    if (ph === this.sigPhase) return;
    this.sigPhase = ph;
    const cyc = t % 34;
    const state = (axis: number) => {
      const c = (cyc + axis * 17) % 34;
      return c < 13 ? 2 : c < 16 ? 1 : 0; // 2 green, 1 amber, 0 red
    };
    const DIM = [0.06, 0.05, 0.04];
    const ON = [
      [3.2, 0.25, 0.15],
      [3.0, 1.6, 0.1],
      [0.2, 2.6, 1.6],
    ];
    for (const s of this.signals) {
      const a = s.lamps.instanceColor!.array as Float32Array;
      for (let i = 0; i < s.axis.length; i++) {
        const st = state(s.axis[i]);
        // left to right: green, amber, red (Japan)
        const lit = [st === 2, st === 1, st === 0];
        const col = [ON[2], ON[1], ON[0]];
        for (let k = 0; k < 3; k++) a.set(lit[k] ? col[k] : DIM, (i * 3 + k) * 3);
      }
      s.lamps.instanceColor!.needsUpdate = true;
    }
  }

  /** 10A: the street props (made once the page knows where the city files are) */
  props: CityProps | null = null;
  /** 10D: the streets' traffic (free roam only) */
  traffic: Traffic | null = null;
  trafficOn(on: boolean, count: number): void {
    if (on && !this.traffic) this.traffic = new Traffic(this.scene, this.world, this.base);
    this.traffic?.setActive(on, count);
  }

  // ── 10B: the baked ground light of the chunks round the player, in one texture every ground
  // material reads (roads, kerbs, pavements, paint): night light on the left, sky on the right ──
  private glImgs = new Map<string, HTMLImageElement>();
  private glCanvas: HTMLCanvasElement | null = null;
  private glTex: THREE.CanvasTexture | null = null;
  private glC = '';
  private glDirty = false;
  private glAt = 0;

  /** a new chunk's ground light picture (night | sky, side by side) */
  private glArrive(k: string, url: string): void {
    const img = new Image();
    img.onload = () => {
      if (!this.chunks.has(k)) return;
      this.glImgs.set(k, img);
      if (!this.hasGL) {
        this.hasGL = true;
        this.poolMat.visible = false; // the bake has the lamps' light on the street
      }
      this.glDirty = true;
    };
    img.src = url;
  }

  private glUpdate(x: number, z: number): void {
    const W = 5;
    const P = 256;
    const cx = Math.floor(x / CH) - 2;
    const cz = Math.floor(z / CH) - 2;
    const key = `${cx}_${cz}`;
    if (key !== this.glC) {
      this.glC = key;
      this.glDirty = true;
    }
    const now = performance.now();
    if (!this.glDirty || !this.hasGL || now - this.glAt < 400) return;
    this.glDirty = false;
    this.glAt = now;
    if (!this.glCanvas) {
      this.glCanvas = document.createElement('canvas');
      this.glCanvas.width = 2 * W * P;
      this.glCanvas.height = W * P;
      this.glTex = new THREE.CanvasTexture(this.glCanvas);
      this.glTex.colorSpace = THREE.NoColorSpace;
      this.glTex.generateMipmaps = false;
      this.glTex.minFilter = THREE.LinearFilter;
      this.glTex.magFilter = THREE.LinearFilter;
    }
    const g = this.glCanvas.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, W * P, W * P);
    g.fillStyle = 'rgb(208,208,208)'; // open sky where there is no bake
    g.fillRect(W * P, 0, W * P, W * P);
    for (const [k, img] of this.glImgs) {
      const [a, b] = k.split('_').map(Number);
      const i = a - cx;
      const j = b - cz;
      if (i < 0 || j < 0 || i >= W || j >= W) continue;
      const y = (W - 1 - j) * P;
      const h = img.naturalWidth / 2;
      g.drawImage(img, 0, 0, h, img.naturalHeight, i * P, y, P, P);
      g.drawImage(img, h, 0, h, img.naturalHeight, W * P + i * P, y, P, P);
    }
    this.glTex!.needsUpdate = true;
    groundUniforms.tGLA.value = this.glTex;
    groundUniforms.uGLA.value.set(cx * CH, cz * CH, 1 / (W * CH), 1);
  }

  /** per frame, with the camera (or player) position */
  update(x: number, z: number): void {
    this.lastX = x;
    this.lastZ = z;
    this.glowU.uConeT.value = (performance.now() / 1000) % 600;
    this.glUpdate(x, z);
    if (!this.props) this.props = new CityProps(this.scene, this.u, this.base);
    this.props.update(x, z, this.chunks.keys(), !this.backdrop);
    this.updateSignals();
    // build at most one waiting chunk per frame
    const r = this.queue.shift();
    if (r) this.build(r);
    // drop far chunks; 9C: the small details only near the camera
    for (const [k, c] of this.chunks) {
      const dx = (c.cx + 0.5) * CH - x;
      const dz = (c.cz + 0.5) * CH - z;
      if (dx * dx + dz * dz > DROP_R * DROP_R) this.drop(k);
      else if (c.detail) {
        const ex = Math.max(Math.abs(dx) - CH / 2, 0);
        const ez = Math.max(Math.abs(dz) - CH / 2, 0);
        c.detail.visible = !this.backdrop && ex * ex + ez * ez < DETAIL_R * DETAIL_R;
      }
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

  private arrive(id: string, meta: Meta, geo: Uint8Array, atlas: string, ao: string, urls: string[]): void {
    const done = (g: Uint8Array) => {
      this.loading.delete(id);
      this.queue.push({ id, meta, geo: g, atlas, ao, urls });
    };
    if (meta.gz) inflate(geo).then(done, () => this.loading.delete(id));
    else done(geo);
  }

  private request(k: string): void {
    this.loading.add(k);
    // 7C: on the web, one binary per chunk (no base64): [len][meta json][len][geometry gz][len][atlas webp][len][shadows jpg]
    if (location.protocol !== 'file:' && !this.noBin) {
      // 9C: the chunk packed in a PNG (hosts that serve only images and scripts), else the plain binary
      fetchPng(`${this.base}c_${k}.png`)
        .catch(() => fetch(`${this.base}c_${k}.bin`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))))
        .then((buf) => {
          const dv = new DataView(buf);
          const parts: Uint8Array[] = [];
          let o = 0;
          for (let i = 0; i < 4; i++) {
            const n = dv.getUint32(o, true);
            parts.push(new Uint8Array(buf, o + 4, n));
            o += 4 + n;
          }
          const meta = JSON.parse(new TextDecoder().decode(parts[0])) as Meta;
          const url = (b: Uint8Array, type: string) => (b.length ? URL.createObjectURL(new Blob([b as BlobPart], { type })) : '');
          const a = url(parts[2], meta.atlas === 'webp' ? 'image/webp' : 'image/jpeg');
          const s = url(parts[3], 'image/jpeg');
          this.arrive(k, meta, parts[1], a, s, [a, s].filter(Boolean));
        })
        .catch(() => {
          this.noBin = true; // no binaries here (only the scripts): don't ask again
          this.requestScript(k);
        });
      return;
    }
    this.requestScript(k);
  }

  private requestScript(k: string): void {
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
    if (this.glImgs.delete(k)) this.glDirty = true;
    this.group.remove(c.group);
    for (const d of c.disposables) d.dispose();
    this.chunks.delete(k);
  }

  private build(raw: Raw): void {
    const { cx, cz } = raw.meta;
    const ox = cx * CH;
    const oz = cz * CH;
    const bytes = raw.geo;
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
    for (const u of raw.urls) disp.push({ dispose: () => URL.revokeObjectURL(u) });
    if (raw.ao) {
      aoTex = this.loader.load(raw.ao);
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
      const kind = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const k = K ? K[i] : 0;
        // 7E: base colours: asphalt, pavers, grass (the shader adds the detail)
        const c = k === 1 ? [0.3, 0.3, 0.31] : k === 2 ? [0.3, 0.42, 0.22] : [0.66, 0.64, 0.6];
        col.set(c, i * 3);
        kind[i] = k;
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
      g.setAttribute('cityK', new THREE.BufferAttribute(kind, 1));
      index(g, parts.gI);
      g.computeVertexNormals();
      // a material per chunk (its own baked shadows), with the city ground shader and the wet road
      const mat = this.groundMat.clone();
      // 10B: the overnight bake's ground light (night light and sky) takes the old shadows' place
      const gl = !!raw.meta.gl && !!aoTex;
      if (aoTex && !gl) {
        mat.aoMap = aoTex;
        mat.aoMapIntensity = 1;
      }
      if (gl) this.glArrive(`${cx}_${cz}`, raw.ao);
      cityGround(mat, this.u);
      patchGround(mat, true, 'city');
      disp.push(mat, { dispose: () => unpatchGround(mat) });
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
      cityAttrs(g, parts.bA, parts.bB);
      index(g, parts.bI);
      const t = this.loader.load(raw.atlas);
      t.flipY = false;
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      const mat = this.buildMat.clone();
      cityShader(mat, this.u, false); // (a clone loses onBeforeCompile)
      mat.map = t;
      const m = new THREE.Mesh(g, mat);
      // no real-time shadows from whole 512 m chunks (the ground shadows are baked): far cheaper
      m.receiveShadow = true;
      grp.add(m);
      disp.push(g, t, mat);
    }
    // 9C: city v2 buildings, lit by the overnight bake (the chunk's 'atlas' is its light map)
    let detail: THREE.Mesh | null = null;
    if (raw.meta.v2 && parts.vI) {
      let lmTex: THREE.Texture | null = null;
      if (raw.atlas) {
        lmTex = this.loader.load(raw.atlas);
        lmTex.colorSpace = THREE.NoColorSpace;
        lmTex.anisotropy = 2;
        disp.push(lmTex);
      }
      const mat = v2Material(this.u, lmTex);
      const v = buildV2(parts, raw.meta.v2, ox, oz, mat);
      grp.add(v.body);
      if (v.detail) {
        detail = v.detail;
        grp.add(detail);
      }
      disp.push(mat, v);
    }
    // plain buildings
    if (parts.oP) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos(parts.oP), 3));
      cityAttrs(g, parts.oA, parts.oB);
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
    // 7E: road markings
    if (parts.mP) {
      const g = new THREE.BufferGeometry();
      const P = pos(parts.mP);
      const n = P.length / 3;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set(parts.mX && parts.mX[i] === 1 ? [0.82, 0.58, 0.12] : [0.86, 0.86, 0.84], i * 3);
      g.setAttribute('position', new THREE.BufferAttribute(P, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      index(g, parts.mI);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, this.markMat);
      m.receiveShadow = true;
      m.renderOrder = 1;
      grp.add(m);
      disp.push(g);
    }
    // 7E: traffic signals (pole, arm, head, and the three lamps, cycling)
    if (parts.sP) {
      const S = parts.sP;
      const n = S.length / 5;
      const body = new THREE.InstancedMesh(this.sigGeo, this.lampMat, n);
      const lamps = new THREE.InstancedMesh(this.sigLampGeo, this.sigLampMat, n * 3);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const one = new THREE.Vector3(1, 1, 1);
      const p = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0);
      const off = new THREE.Matrix4();
      const axis: number[] = [];
      for (let i = 0; i < n; i++) {
        const ang = S[i * 5 + 3] / 1000;
        p.set(S[i * 5] / 32 + ox, S[i * 5 + 1] / 32, S[i * 5 + 2] / 32 + oz);
        q.setFromAxisAngle(up, ang);
        m4.compose(p, q, one);
        body.setMatrixAt(i, m4);
        for (let k = 0; k < 3; k++) {
          off.makeTranslation(-0.36 + k * 0.36, 0, 0);
          lamps.setMatrixAt(i * 3 + k, m4.clone().multiply(off));
        }
        // the two directions at a crossing take turns
        axis.push(Math.round(ang / (Math.PI / 2)) & 1);
      }
      lamps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 9), 3);
      grp.add(body, lamps);
      this.signals.push({ id: raw.id, lamps, axis });
      disp.push({ dispose: () => (body.dispose(), lamps.dispose(), (this.signals = this.signals.filter((x) => x.lamps !== lamps))) });
    }
    // 7C: street lamps and their pools of light
    if (parts.lP) {
      const L = parts.lP;
      const n = L.length / 4;
      const poles = new THREE.InstancedMesh(this.lampGeo, this.lampMat, n);
      const heads = new THREE.InstancedMesh(this.lampHeadGeo, this.lampHeadMat, n);
      const pools = new THREE.InstancedMesh(this.poolGeo, this.poolMat, n);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const one = new THREE.Vector3(1, 1, 1);
      const p = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < n; i++) {
        p.set(L[i * 4] / 32 + ox, L[i * 4 + 1] / 32, L[i * 4 + 2] / 32 + oz);
        q.setFromAxisAngle(up, L[i * 4 + 3] / 1000);
        m4.compose(p, q, one);
        poles.setMatrixAt(i, m4);
        heads.setMatrixAt(i, m4);
        pools.setMatrixAt(i, m4);
      }
      pools.renderOrder = 2;
      grp.add(poles, heads, pools);
      // 7E: where the lamp heads are (for the rain lights and the glow halos)
      const hp: THREE.Vector3[] = [];
      for (let i = 0; i < n; i++) {
        const a = L[i * 4 + 3] / 1000;
        hp.push(new THREE.Vector3(L[i * 4] / 32 + ox + Math.sin(a) * 1.75, L[i * 4 + 1] / 32 + 7.15, L[i * 4 + 2] / 32 + oz + Math.cos(a) * 1.75));
      }
      this.lampHeads.set(raw.id, hp);
      {
        const hg = new THREE.BufferGeometry().setFromPoints(hp);
        const halos = new THREE.Points(hg, this.haloMat);
        halos.renderOrder = 6;
        halos.frustumCulled = false;
        const cones = new THREE.InstancedMesh(this.coneGeo, this.coneMat, n);
        for (let i = 0; i < n; i++) {
          poles.getMatrixAt(i, m4);
          cones.setMatrixAt(i, m4);
        }
        cones.renderOrder = 5;
        grp.add(halos, cones);
        disp.push(hg, { dispose: () => cones.dispose() });
      }
      disp.push({ dispose: () => this.lampHeads.delete(raw.id) });
      disp.push({ dispose: () => (poles.dispose(), heads.dispose(), pools.dispose()) });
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
    this.markParts(grp);
    this.group.add(grp);
    this.chunks.set(raw.id, { key: raw.id, cx, cz, group: grp, walls, disposables: disp, detail });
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

function mergeGeo(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const ps: number[] = [];
  for (const g0 of gs) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    ps.push(...(g.attributes.position.array as Float32Array));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3));
  out.computeVertexNormals();
  return out;
}

/** a soft round pool of light (white centre, fading out) */
function poolTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}

/** 7C: per vertex: sky light, use, seed, floor height (uint8 x4) and the building's base (int16, 1/8 m) */
function cityAttrs(g: THREE.BufferGeometry, A: ArrayLike<number> | undefined, B: ArrayLike<number> | undefined): void {
  const n = g.attributes.position.count;
  const a = A ? new Uint8Array((A as Uint8Array).buffer.slice(0)) : new Uint8Array(n * 4).fill(200);
  g.setAttribute('cityA', new THREE.BufferAttribute(a, 4, false));
  // 7E: base height and footprint middle (x, z) of the building each vertex belongs to
  const b = new Float32Array(n * 3);
  if (B) for (let i = 0; i < n * 3; i++) b[i] = B[i] / 8;
  g.setAttribute('cityB', new THREE.BufferAttribute(b, 3));
}

/**
 * 7C: the city's building shader (on top of MeshStandardMaterial):
 * - the baked sky light darkens street canyons and the foot of tall blocks
 * - plain buildings get rows of darker glass by day, a little colour from their seed
 * - at night windows light up floor by floor (homes warm and sparse, offices cool and busy), shop
 *   fronts glow along the street, and some shops carry neon (vertical signs and bands)
 */
function cityShader(mat: THREE.MeshStandardMaterial, u: CityView['u'], plain: boolean): void {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.uniforms.uWet = groundUniforms.uWet;
    sh.uniforms.uTime = groundUniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 cityA;
attribute vec3 cityB;
varying vec3 vCityW;
varying vec3 vLoc;
varying vec3 vRel;
varying float vCitySky;
varying float vCityBase;
varying float vCityStorey;
flat varying float vCityUse;
flat varying float vCitySeed;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vCityW = (modelMatrix * vec4(transformed, 1.0)).xyz;
vCitySky = cityA.x / 255.0;
vCityUse = cityA.y;
vCitySeed = cityA.z;
vCityStorey = max(2.6, cityA.w / 20.0);
vCityBase = cityB.x;
// measured from the building's own origin and from the camera: small numbers, precise on any GPU
vLoc = vCityW - vec3(cityB.y, cityB.x, cityB.z);
vRel = vCityW - cameraPosition;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uNight;
uniform float uSigns;
uniform float uWin;
uniform float uWet;
uniform float uTime;
varying vec3 vCityW;
varying vec3 vLoc;
varying vec3 vRel;
varying float vCitySky;
varying float vCityBase;
varying float vCityStorey;
flat varying float vCityUse;
flat varying float vCitySeed;
float cityHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 cityNeon(float h) {
  h = floor(h * 6.0);
  return h < 1.0 ? vec3(1.0, 0.18, 0.55) : h < 2.0 ? vec3(0.2, 0.85, 1.0) : h < 3.0 ? vec3(1.0, 0.25, 0.15)
       : h < 4.0 ? vec3(1.0, 0.85, 0.25) : h < 5.0 ? vec3(0.45, 1.0, 0.35) : vec3(0.7, 0.35, 1.0);
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  vec3 fn = normalize(cross(dFdx(vRel), dFdy(vRel)));
  float wall = 1.0 - smoothstep(0.3, 0.6, abs(fn.y));
  float use = vCityUse;
  ${plain ? 'float lum0 = 0.5;' : 'float lum0 = dot(texture(map, vMapUv, 3.0).rgb, vec3(0.3, 0.55, 0.15)); // blurred: the shape of the photo\'s windows, not its grain'}
  ${plain ? `// plain blocks: Tokyo's usual facades (white and grey tile, beige, brick, dark grey); decks are concrete
  float hp = cityHash(vec3(vCitySeed, 3.1, 7.7));
  vec3 pal = hp < 0.3 ? vec3(0.86, 0.85, 0.82) : hp < 0.5 ? vec3(0.66, 0.66, 0.66) : hp < 0.68 ? vec3(0.8, 0.74, 0.64)
           : hp < 0.8 ? vec3(0.56, 0.42, 0.36) : hp < 0.9 ? vec3(0.42, 0.43, 0.45) : vec3(0.72, 0.7, 0.62);
  diffuseColor.rgb *= use > 3.5 ? vec3(0.7, 0.69, 0.66) : pal;` : ''}
  ${plain ? '' : `// bridges: their photos are taken from above (dark decks); their sides and undersides are concrete
  if (use > 3.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.64, 0.63, 0.6), 0.6 * (1.0 - smoothstep(0.6, 0.9, fn.y)));`}
  // baked sky light (decks and bridges keep a little more: their undersides see the bright street)
  diffuseColor.rgb *= mix(use > 3.5 ? 0.6 : 0.34, 1.06, vCitySky);
  if (use > 3.5) totalEmissiveRadiance += diffuseColor.rgb * 0.06 * (1.0 - uNight * 0.7);
  // 7E: grime: dirt at the foot of the walls, streaks running down from ledges; rain darkens and wets it
  if (wall > 0.01) {
    float hy0 = vLoc.y;
    vec2 tg0 = vec2(-fn.z, fn.x);
    float al0 = dot(vLoc.xz, normalize(tg0 + 1e-5));
    float cs = floor(al0 * 1.6);
    float streak = cityHash(vec3(cs, 5.0, vCitySeed)) * (0.65 + 0.35 * sin(hy0 * 0.3 + cs * 1.7));
    float grime = ${plain ? '0.2' : '0.1'} * streak * smoothstep(0.55, 1.0, streak) + 0.16 * (1.0 - smoothstep(0.0, 1.4, hy0));
    diffuseColor.rgb *= 1.0 - grime * wall;
  }
  diffuseColor.rgb *= mix(1.0, 0.74, uWet * wall);
  roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.45, uWet);
  if (use < 3.5 && wall > 0.01) {
    float hy = vLoc.y;
    float fl = floor(hy / vCityStorey);
    float fy = fract(hy / vCityStorey);
    vec2 tg = vec2(-fn.z, fn.x);
    float al = dot(vLoc.xz, normalize(tg + 1e-5));
    float colw = use > 1.5 ? 2.2 : 3.2;
    float ci = floor(al / colw);
    float fx = fract(al / colw);
    float win = step(0.2, fx) * step(fx, 0.8) * step(0.28, fy) * step(fy, 0.8) * wall;
    // how many pixels a window is: far away they melt into an even glow (no flicker, no noise)
    float px = max(fwidth(al / colw), fwidth(hy / vCityStorey));
    float far = smoothstep(0.12, 0.45, px);
    ${plain ? `// plain blocks: rows of dark glass by day, smooth enough to reflect the sky and the street
    float glass = mix(win, 0.3, far) * step(0.5, fl);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.16, 0.2), 0.62 * glass);
    roughnessFactor = mix(roughnessFactor, 0.12, glass);
    metalnessFactor = mix(metalnessFactor, 0.55, glass);` : `// photo walls: their dark parts are glass
    float glassT = smoothstep(0.3, 0.1, lum0) * wall;
    roughnessFactor = mix(roughnessFactor, 0.2, glassT);
    metalnessFactor = mix(metalnessFactor, 0.4, glassT);`}
    float h1 = cityHash(vec3(ci, fl, vCitySeed));
    float h2 = cityHash(vec3(ci * 1.7, fl + 11.0, vCitySeed + 5.0));
    float prob = use < 0.5 ? 0.22 : use < 1.5 ? 0.3 : use < 2.5 ? 0.46 : 0.2;
    // the photo's windows are its dark parts: light those up more
    ${plain ? 'float dark = 1.0;' : 'float dark = 0.15 + 1.1 * smoothstep(0.3, 0.06, lum0);'}
    vec3 wc = (use > 1.5 && h2 > 0.35 ? vec3(0.72, 0.86, 1.0) : vec3(1.0, 0.74, 0.44)) * (0.3 + 0.6 * h2);
    ${plain ? `float lit = mix(step(h1, prob) * win, prob * 0.32 * wall, far) * step(0.5, fl);` : `// photo walls: whole stretches of a floor are lit (a block ~7 m wide), through the photo's own windows
    float hb = cityHash(vec3(floor(al / 7.0), fl, vCitySeed));
    // (the photo's dark parts only nudge it: its grain must not show, so a smooth window grid does the shape)
    float dm = 0.55 + 0.6 * smoothstep(0.3, 0.1, lum0);
    float lit = mix(step(hb, prob * 1.2) * win * dm, prob * 0.3, far) * wall * step(0.5, fl);
    dark = 1.0;`}
    dark = mix(dark, 0.7, far);
    // homes: now and then the blue flicker of a TV
    if (use < 1.5 && h2 < 0.2) wc = vec3(0.32, 0.5, 1.0) * (0.55 + 0.3 * sin(uTime * (3.0 + 9.0 * h1) + h1 * 40.0) + 0.15 * sin(uTime * 17.0 + h2 * 9.0));
    // shop fronts along the street
    float hs0 = cityHash(vec3(floor(al / 5.0), 1.0, vCitySeed));
    float fs = fract(al / 5.0);
    float shop = (use > 0.5 && use < 2.5) ? step(fl, 0.5) * step(0.18, fy) * step(fy, 0.7) * step(0.08, fs) * step(fs, 0.92) * wall * step(hs0, 0.55) : 0.0;
    vec3 sc = hs0 < 0.2 ? vec3(1.0, 0.92, 0.78) : hs0 < 0.4 ? vec3(0.85, 0.95, 1.0) : vec3(1.0, 0.75, 0.5);
    totalEmissiveRadiance += (wc * lit * dark + sc * shop * 0.38) * uWin;
    // neon: vertical signs and bands on the lower floors of shops and offices
    if (use > 0.5 && use < 2.5) {
      float blk = floor(al / 7.5);
      float hs = cityHash(vec3(blk, 2.0, vCitySeed));
      float fa = fract(al / 7.5);
      float vert = step(hs, 0.26) * step(0.42, fa) * step(fa, 0.58) * step(0.5, fl) * step(fl, 4.5 + 3.0 * hs);
      float band = step(0.7, hs) * step(0.5, fl) * step(fl, 1.5) * step(0.12, fy) * step(fy, 0.42);
      vec3 nc = cityNeon(cityHash(vec3(blk, 9.0, vCitySeed)));
      float flick = 0.85 + 0.15 * step(0.5, fract(hs * 91.0));
      totalEmissiveRadiance += nc * (vert + band) * wall * flick * uSigns * (0.35 + 2.6 * uNight);
    }
  }
}`,
      );
  };
}

/** 7E: road paint wears off (tyre tracks, age): blotches of the road showing through */
function markWear(mat: THREE.MeshStandardMaterial): void {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMkW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMkW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vMkW;
float mkN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5), b = fract(sin(dot(i + vec2(1, 0), vec2(127.1, 311.7))) * 43758.5);
  float c = fract(sin(dot(i + vec2(0, 1), vec2(127.1, 311.7))) * 43758.5), d = fract(sin(dot(i + vec2(1, 1), vec2(127.1, 311.7))) * 43758.5);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float w = mkN(vMkW.xz * 1.7) * 0.6 + mkN(vMkW.xz * 7.0) * 0.4;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.27, 0.28), smoothstep(0.55, 0.85, w) * 0.85);
}`,
      );
  };
}

/**
 * 7E: the city's ground: asphalt with cracks, repair patches, oil stains and manhole covers;
 * pavements of small pavers; grass with some life in it; and in the rain, a dark wet film with
 * puddles in the dips (smooth enough for the wet-road mirror to show the lights in them).
 */
function cityGround(mat: THREE.MeshStandardMaterial, u: CityView['u']): void {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = groundUniforms.uWet;
    sh.uniforms.uNight = u.uNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float cityK;\nvarying float vCK;\nvarying vec3 vCW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCK = cityK;\nvCW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vCK;
varying vec3 vCW;
float cgH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cgN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cgH(i), cgH(i + vec2(1, 0)), f.x), mix(cgH(i + vec2(0, 1)), cgH(i + vec2(1, 1)), f.x), f.y); }
// thin crack lines: the edges between random cells
float cgCrack(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = vec2(cgH(i + g), cgH(i + g + 17.3));
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return 1.0 - smoothstep(0.0, 0.045, d2 - d1);
}
float cgPuddle(vec2 p) { return smoothstep(0.6, 0.74, cgN(p * 0.085) * 0.7 + cgN(p * 0.31) * 0.3); }
uniform float uNight;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  vec2 p = vCW.xz;
  float dist = length(vCW - cameraPosition);
  float fine = 1.0 - smoothstep(25.0, 70.0, dist); // fine detail fades out with distance (no shimmer)
  if (vCK < 0.5) {
    // pavers, 30 x 15 cm, laid in a running bond, each a slightly different shade
    vec2 t = p / vec2(0.3, 0.15);
    t.x += floor(t.y) * 0.5;
    vec2 f = fract(t);
    float joint = max(1.0 - smoothstep(0.0, 0.08, f.x), 1.0 - smoothstep(0.0, 0.14, f.y));
    diffuseColor.rgb *= mix(1.0, (0.88 + 0.2 * cgH(floor(t))) * (1.0 - 0.3 * joint), fine);
    diffuseColor.rgb *= 0.86 + 0.24 * cgN(p * 0.25);
  } else if (vCK < 1.5) {
    // asphalt: big repair patches, cracks in places, oil and tyre stains, manhole covers
    vec2 c = floor(p / 9.0);
    vec2 f = fract(p / 9.0);
    float hp = cgH(c);
    float pm = step(hp, 0.2) * step(0.1 + 0.3 * cgH(c + 3.1), f.x) * step(f.x, 0.55 + 0.4 * cgH(c + 5.7)) * step(0.15, f.y) * step(f.y, 0.65 + 0.3 * cgH(c + 1.3));
    diffuseColor.rgb *= mix(1.0, 0.74 + 0.12 * hp, pm);
    float cr = cgCrack(p * 0.6) * smoothstep(0.55, 0.75, cgN(p * 0.04 + 3.0)) * (1.0 - pm);
    diffuseColor.rgb *= 1.0 - 0.5 * cr * fine;
    float st = smoothstep(0.6, 0.82, cgN(p * 0.33 + 7.0)) * smoothstep(0.4, 0.7, cgN(p * 0.05 + 11.0));
    diffuseColor.rgb *= 1.0 - 0.32 * st;
    vec2 mc = floor(p / 23.0);
    vec2 mo = (mc + 0.3 + 0.4 * vec2(cgH(mc + 2.0), cgH(mc + 4.0))) * 23.0;
    float dm = length(p - mo);
    if (cgH(mc + 9.0) < 0.4) {
      float disc = 1.0 - smoothstep(0.31, 0.33, dm);
      float rings = step(0.5, fract(dm * 9.0)) * 0.2 + 0.85;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.19, 0.18) * rings, disc);
    }
  } else {
    diffuseColor.rgb *= 0.78 + 0.44 * cgN(p * 0.4) * (0.7 + 0.3 * cgN(p * 2.3));
  }
  // rain: everything darkens as it soaks; road dips fill with water
  float pud = cgPuddle(p) * step(0.5, vCK) * step(vCK, 1.5);
  diffuseColor.rgb *= mix(1.0, 0.6 - 0.15 * pud, uWet);
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
{
  float pud = cgPuddle(vCW.xz) * step(0.5, vCK) * step(vCK, 1.5);
  roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.5, uWet);
  roughnessFactor = mix(roughnessFactor, 0.05, uWet * pud);
}`,
      );
  };
}

/** 7E: a soft round glow round each lamp head (additive, sized in metres, fades up close) */
function haloMaterial(u: CityView['glowU']): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float uGlow;
      varying float vK;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float d = -mv.z;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(5.5 * projectionMatrix[1][1] * 360.0 / max(d, 1.0), 2.0, 260.0);
        vK = uGlow * smoothstep(2.0, 9.0, d) * (1.0 - smoothstep(260.0, 420.0, d));
      }`,
    fragmentShader: `
      varying float vK;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c) * 2.0;
        float g = exp(-r * r * 5.0) * 0.8 + exp(-r * r * 40.0) * 0.9;
        gl_FragColor = vec4(vec3(1.0, 0.82, 0.58) * g * vK, 1.0);
      }`,
  });
}

/** 7E: the cone of lamplight in wet or hazy air: brightest under the lamp, fading to the ground */
function coneMaterial(u: CityView['glowU']): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying float vH;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vW;
      void main() {
        vH = clamp(position.y / 7.0, 0.0, 1.0);
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uCone;
      uniform float uConeT;
      varying float vH;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vW;
      float ch(float n) { return fract(sin(n) * 43758.5453); }
      void main() {
        // 10B: a shaft of light is thickest through its middle and fades out at its outline
        // (the old one was brightest at the outline: it read as a solid triangle)
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float body = smoothstep(0.05, 0.75, facing);
        // the rain falling through it: thin streaks that slide down
        float col = floor(vW.x * 9.0 + vW.z * 7.0);
        float st = smoothstep(0.82, 1.0, fract(ch(col) * 13.0 + (vW.y + uConeT * 9.5) * (0.35 + 0.2 * ch(col + 3.0))));
        float a = uCone * pow(vH, 1.8) * body * (0.55 + 0.9 * st);
        gl_FragColor = vec4(vec3(1.0, 0.84, 0.6) * a, 1.0);
      }`,
  });
}
