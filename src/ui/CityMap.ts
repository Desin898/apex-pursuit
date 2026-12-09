// ─────────────────────────────────────────────────────────────────────────────
// CityMap (7D) — the full-screen map of Tokyo for free roam (and races in the city): the streets
// (art/tokyo-map.webp), the neighbourhood names, the race circuit in cyan, you, other players, and
// your waypoint. Pan with the mouse or the left stick, zoom with the wheel or the triggers, click
// (or ✕ / A) to set a waypoint there, right-click (or □ / X) to clear it. G, Esc or ○ / B closes.
// The game is paused behind it.
// ─────────────────────────────────────────────────────────────────────────────
import { assetUrl } from './art';
import { DISTRICTS, TOKYO_MAP_BOUNDS as MB } from '../world/tokyo/districts';
import type { WorldData } from '../world/WorldData';

export interface MapMark {
  x: number;
  z: number;
  color: string;
  label?: string;
}

export class CityMap {
  readonly el: HTMLDivElement;
  private cv: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private img = new Image();
  private ready = false;
  open = false;
  /** view centre (world) and scale (px per metre) */
  private cx = 0;
  private cz = 0;
  private k = 0.25;
  private drag: { x: number; y: number; cx: number; cz: number; moved: boolean } | null = null;
  private lap = new Path2D();
  private me = { x: 0, z: 0, yaw: 0 };
  private others: MapMark[] = [];
  waypoint: { x: number; z: number } | null = null;
  /** called when the map wants to close (G / Esc / ○ / B) */
  onClose: () => void = () => {};
  private raf = 0;
  private padPrev: boolean[] = [];

  constructor(world: WorldData) {
    this.el = document.createElement('div');
    this.el.id = 'citymap';
    this.el.hidden = true;
    this.el.innerHTML = `<canvas></canvas>
      <div class="cm-head"><b>Tokyo</b><span>Shibuya · Shinjuku · Minato</span></div>
      <div class="cm-keys"><span><kbd>Click</kbd> Set waypoint</span><span><kbd>Right-click</kbd> Clear</span><span><kbd>Wheel</kbd> Zoom</span><span><kbd>G</kbd> Close</span></div>
      <div class="cm-credit">Map data © OpenStreetMap contributors</div>`;
    document.body.appendChild(this.el);
    this.cv = this.el.querySelector('canvas')!;
    this.g = this.cv.getContext('2d')!;
    this.img.onload = () => {
      this.ready = true;
      if (this.open) this.draw();
    };
    this.img.src = assetUrl('tokyo-map');
    world.samples.forEach((s, i) => (i ? this.lap.lineTo(s.x, s.z) : this.lap.moveTo(s.x, s.z)));
    this.lap.closePath();
    const c = this.cv;
    c.addEventListener('mousedown', (e) => {
      this.drag = { x: e.clientX, y: e.clientY, cx: this.cx, cz: this.cz, moved: false };
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.drag || !this.open) return;
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) this.drag.moved = true;
      const dpr = window.devicePixelRatio || 1;
      this.cx = this.drag.cx - (dx * dpr) / this.k;
      this.cz = this.drag.cz - (dy * dpr) / this.k;
      this.clamp();
      this.draw();
    });
    window.addEventListener('mouseup', (e) => {
      if (!this.drag || !this.open) return;
      const d = this.drag;
      this.drag = null;
      if (!d.moved && e.button === 0) {
        const [wx, wz] = this.toWorld(e.clientX, e.clientY);
        this.waypoint = { x: wx, z: wz };
        this.draw();
      }
    });
    c.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.waypoint = null;
      this.draw();
    });
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const [wx, wz] = this.toWorld(e.clientX, e.clientY);
        const f = Math.exp(-e.deltaY * 0.0015);
        this.zoomAt(wx, wz, f);
      },
      { passive: false },
    );
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (e.code === 'KeyG' || e.code === 'Escape' || e.code === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        this.onClose();
      }
    }, true);
    window.addEventListener('resize', () => this.open && this.draw());
  }

  /** Open centred on you. */
  show(me: { x: number; z: number; yaw: number }, others: MapMark[]): void {
    this.me = me;
    this.others = others;
    this.open = true;
    this.el.hidden = false;
    this.cx = me.x;
    this.cz = me.z;
    this.k = 0.32 * (window.devicePixelRatio || 1);
    this.padPrev = [];
    this.draw();
    const tick = () => {
      if (!this.open) return;
      this.pollPad();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  hide(): void {
    this.open = false;
    this.el.hidden = true;
    cancelAnimationFrame(this.raf);
  }

  private pollPad(): void {
    const gp = navigator.getGamepads?.().find((p) => p && p.connected);
    if (!gp) return;
    const ax = (i: number) => {
      const v = gp.axes[i] ?? 0;
      return Math.abs(v) < 0.15 ? 0 : v;
    };
    const b = (i: number) => !!gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5);
    const edge = (i: number) => b(i) && !this.padPrev[i];
    let changed = false;
    const sx = ax(0);
    const sy = ax(1);
    if (sx || sy) {
      this.cx += (sx * 14) / (this.k / (window.devicePixelRatio || 1));
      this.cz += (sy * 14) / (this.k / (window.devicePixelRatio || 1));
      this.clamp();
      changed = true;
    }
    const zt = (gp.buttons[7]?.value ?? 0) - (gp.buttons[6]?.value ?? 0);
    if (Math.abs(zt) > 0.05) {
      this.zoomAt(this.cx, this.cz, Math.exp(zt * 0.05), false);
      changed = true;
    }
    if (edge(0)) {
      this.waypoint = { x: this.cx, z: this.cz };
      changed = true;
    }
    if (edge(2)) {
      this.waypoint = null;
      changed = true;
    }
    if (edge(1) || edge(17) || edge(13)) this.onClose();
    this.padPrev = gp.buttons.map((_, i) => b(i));
    if (changed) this.draw();
  }

  private zoomAt(wx: number, wz: number, f: number, keepPoint = true): void {
    const dpr = window.devicePixelRatio || 1;
    const k0 = this.k;
    this.k = Math.min(3 * dpr, Math.max(0.07 * dpr, this.k * f));
    if (keepPoint) {
      // keep the point under the cursor still
      this.cx = wx - ((wx - this.cx) * k0) / this.k;
      this.cz = wz - ((wz - this.cz) * k0) / this.k;
    }
    this.clamp();
    this.draw();
  }

  private clamp(): void {
    this.cx = Math.min(MB.x1, Math.max(MB.x0, this.cx));
    this.cz = Math.min(MB.z1, Math.max(MB.z0, this.cz));
  }

  private toWorld(clientX: number, clientY: number): [number, number] {
    const r = this.cv.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const px = (clientX - r.left) * dpr;
    const py = (clientY - r.top) * dpr;
    return [this.cx + (px - this.cv.width / 2) / this.k, this.cz + (py - this.cv.height / 2) / this.k];
  }

  private draw(): void {
    const dpr = window.devicePixelRatio || 1;
    const W = Math.round(this.el.clientWidth * dpr);
    const H = Math.round(this.el.clientHeight * dpr);
    if (this.cv.width !== W || this.cv.height !== H) {
      this.cv.width = W;
      this.cv.height = H;
    }
    const g = this.g;
    const k = this.k;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#121418';
    g.fillRect(0, 0, W, H);
    // world → screen
    g.setTransform(k, 0, 0, k, W / 2 - this.cx * k, H / 2 - this.cz * k);
    if (this.ready) {
      g.imageSmoothingQuality = 'high';
      g.drawImage(this.img, MB.x0, MB.z0, MB.x1 - MB.x0, MB.z1 - MB.z0);
    }
    // the race circuit
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(79,209,217,0.75)';
    g.lineWidth = 5 / k * dpr;
    g.stroke(this.lap);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const P = (x: number, z: number): [number, number] => [W / 2 + (x - this.cx) * k, H / 2 + (z - this.cz) * k];
    // neighbourhoods
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const d of DISTRICTS) {
      if (!d.big && k < 0.22 * dpr) continue;
      const [x, y] = P(d.x, d.z);
      g.font = `${d.big ? 700 : 600} ${(d.big ? 15 : 12) * dpr}px system-ui, sans-serif`;
      g.lineWidth = 4 * dpr;
      g.strokeStyle = 'rgba(10,12,15,0.85)';
      g.strokeText(d.name.toUpperCase(), x, y);
      g.fillStyle = d.big ? 'rgba(240,236,226,0.95)' : 'rgba(200,204,210,0.8)';
      g.fillText(d.name.toUpperCase(), x, y);
    }
    // other players
    for (const o of this.others) {
      const [x, y] = P(o.x, o.z);
      g.beginPath();
      g.arc(x, y, 7 * dpr, 0, Math.PI * 2);
      g.fillStyle = o.color;
      g.fill();
      g.lineWidth = 2 * dpr;
      g.strokeStyle = '#0a0b0e';
      g.stroke();
    }
    // waypoint
    if (this.waypoint) {
      const [x, y] = P(this.waypoint.x, this.waypoint.z);
      pin(g, x, y, dpr);
      const dist = Math.hypot(this.waypoint.x - this.me.x, this.waypoint.z - this.me.z);
      g.font = `700 ${13 * dpr}px system-ui, sans-serif`;
      g.fillStyle = '#ffd34d';
      g.strokeStyle = 'rgba(10,12,15,0.9)';
      g.lineWidth = 4 * dpr;
      const t = dist > 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
      g.strokeText(t, x, y + 18 * dpr);
      g.fillText(t, x, y + 18 * dpr);
    }
    // you
    {
      const [x, y] = P(this.me.x, this.me.z);
      g.save();
      g.translate(x, y);
      g.rotate(Math.PI - this.me.yaw);
      g.beginPath();
      g.moveTo(0, -13 * dpr);
      g.lineTo(9 * dpr, 10 * dpr);
      g.lineTo(0, 5 * dpr);
      g.lineTo(-9 * dpr, 10 * dpr);
      g.closePath();
      g.fillStyle = '#ffffff';
      g.fill();
      g.lineWidth = 2.5 * dpr;
      g.strokeStyle = '#0a0b0e';
      g.stroke();
      g.restore();
    }
  }
}

/** a map pin (yellow, Forza-style) with its point at (x, y) */
export function pin(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  g.beginPath();
  g.moveTo(x, y);
  g.bezierCurveTo(x - 4 * s, y - 8 * s, x - 9 * s, y - 12 * s, x - 9 * s, y - 18 * s);
  g.arc(x, y - 18 * s, 9 * s, Math.PI, 0);
  g.bezierCurveTo(x + 9 * s, y - 12 * s, x + 4 * s, y - 8 * s, x, y);
  g.fillStyle = '#ffd34d';
  g.fill();
  g.lineWidth = 2 * s;
  g.strokeStyle = '#0a0b0e';
  g.stroke();
  g.beginPath();
  g.arc(x, y - 18 * s, 3.5 * s, 0, Math.PI * 2);
  g.fillStyle = '#0a0b0e';
  g.fill();
}
