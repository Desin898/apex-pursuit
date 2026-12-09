// ─────────────────────────────────────────────────────────────────────────────
// Hub (8B) — the home screen as a Forza-style tile board.
//
// A tab bar along the top (HOME · RACE · CARS · ONLINE · PROGRESS, switched with Q / E or L1 / R1
// or by clicking), the player's car, name and Speed Points on the right, and under it a 6 × 3 grid
// of tiles of mixed sizes: big picture tiles for the things you do most, small ones for the rest.
// Every tile does something real; the few that wait for a later phase say so and can't be picked.
// The colours are ours (deep teal glass with a colour band per kind of tile), the layout Forza's.
// ─────────────────────────────────────────────────────────────────────────────

export type Tone = 'teal' | 'violet' | 'amber' | 'rose' | 'lime' | 'sky' | 'ink';

export interface Tile {
  id: string;
  title: string;
  sub?: string;
  /** column, row, width, height in the 6 × 3 grid (1-based) */
  at: [number, number, number, number];
  tone: Tone;
  icon: string;
  /** a picture behind the tile (url) */
  art?: string;
  /** a short label in the corner ("NEW", "HERE", "3 / 4") */
  badge?: string;
  /** a big number or value shown on the tile (progress tiles) */
  value?: string;
  /** 0..1: a progress bar along the bottom */
  bar?: number;
  /** can't be picked yet: the reason, shown on the tile */
  locked?: string;
  act?: () => void;
}

export interface HubTab {
  id: string;
  name: string;
  tiles: () => Tile[];
}

export const HUB_ICONS: Record<string, string> = {
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 01-8 0z"/><path d="M8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4"/><path d="M12 13v4M8.5 20h7M10 17h4"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.5a3 3 0 010 5.5M18 14.5c1.9.9 3 2.9 3 5.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 3h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 005 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 002 1.2L10 21h4l.5-2.6a7 7 0 002-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  garage: '<path d="M3 11l9-6 9 6v9H3z"/><path d="M7 20v-5h10v5"/>',
  drift: '<path d="M4 17c3-6 7-9 13-9"/><path d="M14 5l3 3-3 3"/><path d="M4 21c1.5-1 3-1.4 5-1.4M11 20c1.5-.6 3-.8 4.5-.6"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  drone: '<circle cx="5" cy="6" r="2.2"/><circle cx="19" cy="6" r="2.2"/><circle cx="5" cy="18" r="2.2"/><circle cx="19" cy="18" r="2.2"/><path d="M7 7.5l3 3M17 7.5l-3 3M7 16.5l3-3M17 16.5l-3-3"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/>',
  car: '<path d="M3 15l2-5c.5-1.3 1.6-2 3-2h8c1.4 0 2.5.7 3 2l2 5v3H3z"/><circle cx="7.5" cy="16.5" r="1.6"/><circle cx="16.5" cy="16.5" r="1.6"/><path d="M5 11h14"/>',
  paint: '<path d="M4 20c1-3 3-4 5-4 0 2-1 4-5 4z"/><path d="M9 16l9-9a2 2 0 00-3-3l-9 9"/>',
  gauge: '<path d="M4 17a8 8 0 1116 0"/><path d="M12 17l4-5"/><path d="M7 17h10"/>',
  wheel: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/><path d="M12 4v5.5M12 14.5V20M4 12h5.5M14.5 12H20"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2 2M14 9l2 2"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.4 3.6 5.3 3.6 8.5s-1.1 6.1-3.6 8.5c-2.5-2.4-3.6-5.3-3.6-8.5S9.5 5.9 12 3.5z"/>',
  shield: '<path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z"/>',
  mountain: '<path d="M3 19l6-10 4 6 3-4 5 8z"/>',
  city: '<path d="M3 21V10l5-3v14M8 21V4h7v17M15 21V9l6 3v9"/><path d="M11 8h1M11 12h1M11 16h1"/>',
  timer: '<circle cx="12" cy="13" r="7.5"/><path d="M12 13V9M10 3h4"/>',
  bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7"/>',
  barn: '<path d="M3 21V10l9-6 9 6v11z"/><path d="M9 21v-6h6v6M9 15l6 6M15 15l-6 6"/>',
  speed: '<path d="M3 12h7M5 8h6M5 16h6"/><path d="M14 6l6 6-6 6"/>',
  elim: '<circle cx="8" cy="12" r="3"/><circle cx="16" cy="12" r="3"/><path d="M14 10l4 4M18 10l-4 4"/>',
  drag: '<path d="M3 8h18M3 16h18"/><path d="M7 12h3M14 12h3"/><path d="M20 5v14"/>',
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

export class Hub {
  tab = 0;
  /** called after the grid is rebuilt (so the page can re-focus a tile) */
  onRender: (first: HTMLElement | null) => void = () => {};
  onSound: (k: 'move' | 'accept') => void = () => {};

  constructor(
    private tabsEl: HTMLElement,
    private gridEl: HTMLElement,
    private tabs: HubTab[],
  ) {
    this.renderTabs();
  }

  private renderTabs(): void {
    this.tabsEl.querySelectorAll('.hub-tab').forEach((e) => e.remove());
    const rb = this.tabsEl.querySelector('.hub-rb');
    this.tabs.forEach((t, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hub-tab' + (i === this.tab ? ' on' : '');
      b.textContent = t.name;
      b.dataset.tab = t.id;
      b.addEventListener('click', () => this.setTab(i, true));
      this.tabsEl.insertBefore(b, rb);
    });
  }

  setTab(i: number, sound = false): void {
    const n = this.tabs.length;
    const next = ((i % n) + n) % n;
    if (sound && next !== this.tab) this.onSound('move');
    this.tab = next;
    this.tabsEl.querySelectorAll<HTMLElement>('.hub-tab').forEach((b, j) => b.classList.toggle('on', j === this.tab));
    this.render();
  }
  step(d: number): void {
    this.setTab(this.tab + d, true);
  }
  get tabId(): string {
    return this.tabs[this.tab].id;
  }

  /** rebuild the current tab's tiles (also to refresh their numbers) */
  render(keepFocusId?: string | null): void {
    const tiles = this.tabs[this.tab].tiles();
    const g = this.gridEl;
    g.innerHTML = '';
    g.dataset.tab = this.tabs[this.tab].id;
    let first: HTMLElement | null = null;
    let keep: HTMLElement | null = null;
    tiles.forEach((t, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      const [c, r, w, h] = t.at;
      const size = w * h >= 4 ? 'xl' : w >= 2 ? 'wide' : h >= 2 ? 'tall' : 'sm';
      b.className = `tile tone-${t.tone} size-${size}${t.art ? ' has-art' : ''}${t.value ? ' has-value' : ''}${t.locked ? ' locked' : ''}`;
      b.style.gridColumn = `${c} / span ${w}`;
      b.style.gridRow = `${r} / span ${h}`;
      b.style.setProperty('--d', `${k * 28}ms`);
      b.dataset.nav = '';
      b.dataset.tile = t.id;
      if (t.locked) b.setAttribute('aria-disabled', 'true');
      b.innerHTML =
        (t.art ? `<span class="art" style="background-image:url('${t.art.replace(/'/g, '%27')}')"></span>` : '') +
        `<span class="band"></span>` +
        `<svg class="glyph" viewBox="0 0 24 24">${HUB_ICONS[t.icon] ?? ''}</svg>` +
        (t.badge ? `<span class="badge">${esc(t.badge)}</span>` : '') +
        (t.value ? `<span class="value num">${t.value}</span>` : '') +
        `<span class="tx"><b>${esc(t.title)}</b>${t.sub ? `<small>${esc(t.sub)}</small>` : ''}${t.locked ? `<small class="why"><svg viewBox="0 0 24 24">${HUB_ICONS.lock}</svg>${esc(t.locked)}</small>` : ''}</span>` +
        (t.bar !== undefined ? `<span class="bar"><i style="width:${Math.round(Math.max(0, Math.min(1, t.bar)) * 100)}%"></i></span>` : '');
      b.addEventListener('click', () => {
        if (t.locked || !t.act) return;
        this.onSound('accept');
        t.act();
      });
      g.appendChild(b);
      if (!first && !t.locked) first = b;
      if (keepFocusId && t.id === keepFocusId) keep = b;
    });
    this.onRender(keep ?? first);
  }
}
