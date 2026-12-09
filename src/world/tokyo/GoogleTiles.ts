// ─────────────────────────────────────────────────────────────────────────────
// GoogleTiles (7E, a test you can switch on) — Google's Photorealistic 3D Tiles streamed live as
// Tokyo's backdrop, with your own Map Tiles API key (Settings › Google 3D city). Nothing from it is
// saved or turned into game data: Google's terms forbid caching, extracting or deriving models from
// the tiles, so the game keeps its own city (PLATEAU / OpenStreetMap) for the roads, the heights and
// the walls you hit, and only draws Google's mesh. Google's logo and the data credits stay on screen
// while it's showing, as the terms ask. Billing: one session (up to 3 h of play) per root request;
// the first 1,000 a month are free, then about $6 per 1,000.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import { GoogleCloudAuthPlugin } from '3d-tiles-renderer/plugins';
import { TOKYO_GEO } from './data';

const DATUM = 40.1; // ellipsoid → the map's heights (the same offset the PLATEAU models need here)
const KEY = 'apex-google-tiles-key';

export function googleKey(): string {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}
export function setGoogleKey(k: string): void {
  try {
    if (k) localStorage.setItem(KEY, k);
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
}

export class GoogleTiles {
  private tiles: TilesRenderer;
  private credit: HTMLDivElement;
  private creditT = 0;
  error = '';
  /** some tiles have arrived (so the game's own city can step aside) */
  loaded = false;

  constructor(
    key: string,
    private scene: THREE.Scene,
  ) {
    const t = new TilesRenderer();
    t.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: key, autoRefreshToken: true, useRecommendedSettings: true }));
    t.errorTarget = 16;
    t.addEventListener('load-model', () => {
      this.loaded = true;
    });
    t.addEventListener('load-error', (e: { error?: Error }) => {
      this.error = e.error?.message ?? 'load error';
    });
    // ECEF → the map: x east, y up (above sea level), z south, origin at the map's centre
    const la = THREE.MathUtils.degToRad(TOKYO_GEO.lat0);
    const lo = THREE.MathUtils.degToRad(TOKYO_GEO.lon0);
    const a = 6378137;
    const e2 = 0.00669437999014;
    const N = a / Math.sqrt(1 - e2 * Math.sin(la) ** 2);
    const O = new THREE.Vector3(N * Math.cos(la) * Math.cos(lo), N * Math.cos(la) * Math.sin(lo), N * (1 - e2) * Math.sin(la));
    const E = new THREE.Vector3(-Math.sin(lo), Math.cos(lo), 0);
    const Nn = new THREE.Vector3(-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la));
    const U = new THREE.Vector3(Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la));
    const S = Nn.clone().negate();
    const m = new THREE.Matrix4().set(E.x, E.y, E.z, -E.dot(O), U.x, U.y, U.z, -U.dot(O) - DATUM, S.x, S.y, S.z, -S.dot(O), 0, 0, 0, 1);
    t.group.matrixAutoUpdate = false;
    t.group.matrix.copy(m);
    t.group.updateMatrixWorld(true);
    scene.add(t.group);
    this.tiles = t;
    // Google's logo and the data credits (bottom left, while the tiles are showing)
    this.credit = document.createElement('div');
    this.credit.id = 'google-credit';
    this.credit.innerHTML = '<b>Google</b><span></span>';
    document.body.appendChild(this.credit);
  }

  update(camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer, dt: number): void {
    const t = this.tiles;
    t.setCamera(camera);
    t.setResolutionFromRenderer(camera, renderer);
    camera.updateMatrixWorld();
    t.update();
    this.creditT -= dt;
    if (this.creditT <= 0) {
      this.creditT = 1;
      const a = t.getAttributions().filter((x) => x.type === 'string').map((x) => String(x.value));
      (this.credit.querySelector('span') as HTMLSpanElement).textContent = (this.error ? `3D Tiles: ${this.error} · ` : '') + [...new Set(a)].join('; ');
    }
  }

  set visible(on: boolean) {
    this.tiles.group.visible = on;
    this.credit.hidden = !on;
  }

  dispose(): void {
    this.scene.remove(this.tiles.group);
    this.tiles.dispose();
    this.credit.remove();
  }
}
