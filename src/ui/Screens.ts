// ─────────────────────────────────────────────────────────────────────────────
// Screens — the menu pages outside a race: loading, home, car select and garage.
// Pages slide and fade between each other; each page owns a Nav for mouse / keyboard /
// DualShock 4 focus. main.ts owns the game; it hands this class a small set of callbacks.
// ─────────────────────────────────────────────────────────────────────────────
import { Color } from 'three';
import { VENUES } from '../world/venues';
import { fitLaps, joinText, lapChoices, pursuitPacing } from '../game/pacing';
import { PAINTS } from '../config';
import { Settings } from '../core/Settings';
import { formatLap } from '../game/LapTimer';
import { Actions, DeviceKind, glyph } from '../input/InputManager';
import { CALIPER_COLOURS, CAR_MODELS, EDITIONS, editionById, modelOf, FINISHES, Loadout, lookOf, perfOf, PRINTS, rarityOf, RIM_COLOURS, statsOf, STYLE_COLOURS, STYLES, UNDERGLOW_COLOURS } from '../vehicle/Cars';
import { artUrl, assetUrl } from './art';
import { Hub, HUB_ICONS, HubTab, Tile } from './Hub';
import { buyCar, fitPart, lockText, owns, partById, partCost, PARTS, type PartId, type Upgrades } from '../game/Upgrades';
import { MODE_BLURB, MODE_NAMES, ModeKind } from '../game/Modes';
import { Nav } from './Nav';
import { MusicMenu } from './MusicMenu';

export type PageId = 'loading' | 'home' | 'cars' | 'garage' | 'event' | 'results' | 'music';

export interface BoardRow {
  place: number;
  name: string;
  color: number;
  me: boolean;
  gap?: string;
  best?: number;
}

export interface ScreenHooks {
  settings: Settings;
  save(): void;
  sound(kind: 'move' | 'accept' | 'back'): void;
  /** the garage or car select changed the loadout: re-apply it to the 3D car */
  lookChanged(): void;
  race(): void;
  freeRun(): void;
  /** 8B: free roam straight into photo mode (drone: with the panel tucked away) */
  photo(drone: boolean): void;
  online(): void;
  openSettings(): void;
  /** 8C: turn the showroom shot by hand; read or set the turntable */
  garageOrbit?(d: number): void;
  garageSpin?(on?: boolean): boolean;
  onlineInfo(): { status: string; players: number; host: boolean };
  /** 4D: the venue loaded now, and switching (reloads the world) */
  venueId(): string;
  /** 5B: this venue's point-to-point routes (sprints, touge) */
  routes(): { id: string; name: string; blurb: string; len: number }[];
  switchVenue(id: string): void;
  /** rendered studio pictures, one per edition (may be empty strings until ready) */
  cardImages(): string[];
  /** the event card's Start race */
  startRace(): void;
  restart(): void;
  home(): void;
  /** the results screen's Next event: name of the next event, or null when it can't be offered */
  nextEventName(): string | null;
  nextEvent(): void;
  /** the name of the event as set up now */
  eventName(): string;
  gridRows(): BoardRow[];
  resultRows(): BoardRow[];
  resultInfo(): {
    place: number; field: number; time: number; best: number; earned: number; laps: number; over: boolean; bounty?: number; bountyLog?: [string, number][];
    /** 5B: a route race's distance (replaces "N laps") */
    dist?: string;
    /** 8D: drift zone, time attack, speed traps, elimination */
    mode8?: { kind: string; name: string; medal: 'gold' | 'silver' | 'bronze' | null; value: string; label: string; traps: number[]; out?: number };
    /** 5B: a touge battle's outcome */
    touge?: { winner: 'you' | 'rival' | 'draw'; score: [number, number]; rival: string; rounds: string[] };
  };
  trackShape(): { pts: [number, number][]; start: number; length: number };
  /** weather or time changed on the event card: show it behind the menus */
  conditionsChanged(): void;
  /** 4D.1: the music page */
  music: MusicMenu;
}

const $ = (id: string) => document.getElementById(id)!;
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const ICONS: Record<string, string> = {
  race: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  free: '<circle cx="12" cy="12" r="8"/><path d="M12 12l4-3"/><path d="M12 4v2M20 12h-2M4 12h2"/>',
  pursuit: '<path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z"/>',
  online: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.5a3 3 0 010 5.5M18 14.5c1.9.9 3 2.9 3 5.5"/>',
  garage: '<path d="M3 11l9-6 9 6v9H3z"/><path d="M7 20v-5h10v5"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 3h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 005 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 002 1.2L10 21h4l.5-2.6a7 7 0 002-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>',
};
const CHEV = '<svg viewBox="0 0 24 24" width="18" height="18" style="stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round"><path d="M9 5l7 7-7 7"/></svg>';

/** 8B: Forza's class colours (D … X) for the performance badge */
const GX_ICONS: Record<string, string> = {
  spray: '<path d="M9 8h6v12H9z"/><path d="M10 8V5h4v3M16 4h1M17 6h2M16 2h1"/>',
  brake: '<circle cx="11" cy="12" r="7"/><circle cx="11" cy="12" r="2"/><path d="M16 6a8 8 0 013 6 8 8 0 01-3 6"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="15" r="1.2"/><circle cx="15" cy="9" r="1.2"/><circle cx="9" cy="15" r="1.2"/>',
  reset: '<path d="M4 12a8 8 0 108-8 8 8 0 00-6 2.7M4 4v4h4"/>',
  turn: '<path d="M20 12a8 8 0 11-2.3-5.6M20 4v5h-5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 015 0c0 2-2.5 2-2.5 4M12 17h.01"/>',
  piston: '<rect x="7" y="3" width="10" height="7" rx="1"/><path d="M7 6h10M12 10v5"/><circle cx="12" cy="18" r="3"/>',
  turbo: '<circle cx="12" cy="12" r="8"/><path d="M12 12l5-3M12 12l-1 6M12 12l-5-3"/><circle cx="12" cy="12" r="1.5"/>',
  intake: '<path d="M3 8h8a4 4 0 014 4v0a4 4 0 004 4h2M3 16h4"/><path d="M3 6v4M3 14v4"/>',
  exhaust: '<path d="M3 14h11a3 3 0 003-3V8"/><ellipse cx="17" cy="6" rx="3" ry="2"/><path d="M5 18c1-1 2-1 3 0s2 1 3 0"/>',
  gears: '<circle cx="9" cy="9" r="4"/><circle cx="16.5" cy="15.5" r="3.5"/><path d="M9 3v2M9 13v2M3 9h2M13 9h2M16.5 10.5v1.5M16.5 19v1.5M11.5 15.5H13M20 15.5h1.5"/>',
  spring: '<path d="M8 3h8M8 21h8"/><path d="M8 5l8 2-8 2 8 2-8 2 8 2-8 2 8 2"/>',
  feather: '<path d="M20 4C10 4 5 10 5 19l3-3"/><path d="M20 4c0 8-5 12-12 12M9 11h6"/>',
  wing: '<path d="M3 9h18l-2 3H5z"/><path d="M7 12v6M17 12v6M5 18h4M15 18h4"/>',
};

const CLASS_COLOURS: Record<string, string> = { D: '#3fd0ff', C: '#ffd23a', B: '#ff8c2e', A: '#ff4a4a', S1: '#b05cff', S2: '#3d6cff', X: '#4cd964' };

const TIPS = [
  '<b>Drift to refill nitrous.</b> Holding a slide tops the tank up faster than driving straight.',
  '<b>Tuck in behind a rival</b> on the straights: the slipstream cuts your drag by up to a third.',
  '<b>Handbrake, then throttle.</b> A short tap of ✕ / Space swings the tail out; feed the power back in to hold it.',
  '<b>Air time pays.</b> The ramps on the link road and skid pad refill nitrous while you are flying.',
  '<b>Online, the host runs the AI.</b> Each new friend who joins sends everyone back to the grid.',
  '<b>Change editions in the Garage.</b> Sport grips harder, Nitro carries a bigger tank, Pursuit shrugs off contact.',
];

const TIPS_PLAIN = TIPS.map((t) => t.replace(/<[^>]+>/g, ''));

/** 4.5: a model's name for the cards, with its maker for imported cars ("Maker Model"). */
function fullName(editionId: string): string {
  const m = modelOf(editionId);
  return m.maker ? `${m.maker} ${m.name}` : m.name;
}

export class Screens {
  current: PageId | null = 'loading';
  private navs: Partial<Record<PageId, Nav>> = {};
  private device: DeviceKind = 'keyboard';
  private carIndex = 0;
  private heroTimer = 0;
  private heroStart = 0;
  private profileCache = '';
  /** 5E: the title screen after the first load ("Press Enter" / "Press ✕"), with its attract film */
  private title: { t: number; film: boolean; go: boolean; label: string } | null = null;

  constructor(private h: ScreenHooks) {
    // Loading art and a random tip straight away
    $('loading-art').style.backgroundImage = `url("${artUrl('title')}")`;
    $('loading-tip').innerHTML = TIPS[Math.floor(Math.random() * TIPS.length)];

    for (const id of ['home', 'cars', 'garage', 'event', 'results'] as PageId[]) {
      const nav = new Nav($(id));
      nav.onMove = () => this.h.sound('move');
      this.navs[id] = nav;
      $(id).querySelectorAll<HTMLElement>('[data-back]').forEach((b) => b.addEventListener('click', () => this.back()));
    }
    // 4D.1: the music page has its own Nav (it handles the extra buttons)
    const mm = this.h.music;
    this.navs.music = mm.nav;
    $('music').querySelectorAll<HTMLElement>('[data-back]').forEach((b) => b.addEventListener('click', () => this.back()));
    mm.wire();
    mm.openRequest = () => {
      if (this.current === 'home') {
        this.h.sound('accept');
        this.show('music');
      }
    };
    this.buildHome();
    this.buildCars();
    $('cars-garage').addEventListener('click', () => {
      this.chooseEdition(false);
      this.openGarage();
    });
    $('cars-choose').addEventListener('click', () => {
      const e = EDITIONS[this.carIndex];
      const st = this.h.settings;
      if (!owns(st, e.id)) {
        // 9B: the Autoshow: buy it if you can afford it
        if ((e.price ?? 0) > 0 && e.unlock <= st.speedPoints && (st.credits ?? 0) >= (e.price ?? 0) && buyCar(st, e.id)) {
          this.h.save();
          this.h.sound('accept');
          this.layoutCars();
          this.refreshHome(true);
        } else this.h.sound('back');
        return;
      }
      this.chooseEdition(true);
      this.show('home', true);
    });
    $('garage-done').addEventListener('click', () => this.show(this.gxFrom, true));
    $('garage-reset').addEventListener('click', () => {
      const l = this.h.settings.loadout;
      Object.assign(l, { paint: null, customColor: null, finish: null, rim: null, caliper: null, underglow: null, sat: null, refl: null, style: null, styleColor: null, print: null });
      this.saveLook();
      this.buildGarage();
    });
    $('event-start').addEventListener('click', () => {
      this.h.sound('accept');
      this.h.startRace();
    });
    $('results-restart').addEventListener('click', () => {
      this.h.sound('accept');
      this.h.restart();
    });
    $('results-next').addEventListener('click', () => {
      this.h.sound('accept');
      this.h.nextEvent();
    });
    $('results-home').addEventListener('click', () => {
      this.h.sound('accept');
      this.h.home();
    });
    const gar = this.navs.garage!;
    gar.onPrev = () => {
      this.gxTab = (this.gxTab + 2) % 3;
      this.h.sound('move');
      this.buildGarage();
      gar.reset($('gx-navlist').querySelector('.gx-tile') as HTMLElement);
    };
    gar.onNext = () => {
      this.gxTab = (this.gxTab + 1) % 3;
      this.h.sound('move');
      this.buildGarage();
      gar.reset($('gx-navlist').querySelector('.gx-tile') as HTMLElement);
    };
    const home = this.navs.home!;
    home.onPrev = () => this.hub.step(-1);
    home.onNext = () => this.hub.step(1);
    const cars = this.navs.cars!;
    cars.onPrev = () => this.slide(-1);
    cars.onNext = () => this.slide(1);
    this.setHero();
    window.addEventListener('resize', () => this.setHero());
  }

  // ── 5E: title screen ───────────────────────────────────────────────────
  /** Turn the finished loading screen into the title screen: the key art and a press-to-start prompt. */
  startTitle(): void {
    this.title = { t: 0, film: false, go: false, label: '' };
    const page = $('loading');
    page.classList.add('ready');
    page.addEventListener('pointerdown', () => this.title && (this.title.go = true));
    const v = $('loading-video') as HTMLVideoElement;
    v.addEventListener('error', () => v.remove());
  }
  get titleActive(): boolean {
    return this.title !== null;
  }
  /**
   * Call every frame while the title screen is up. After 2.5 s with no answer the trailer plays
   * (muted, looping) until the player presses something. Returns true once they have.
   */
  updateTitle(dt: number, anyInput: boolean, pad: DeviceKind | null): boolean {
    const T = this.title;
    if (!T) return false;
    if (this.current !== 'loading') {
      // something else opened a page (a test tool, an online invite): drop the title screen
      this.title = null;
      $('loading').classList.remove('ready', 'film');
      (document.getElementById('loading-video') as HTMLVideoElement | null)?.pause();
      return true;
    }
    T.t += dt;
    const label = pad ? `Press <kbd>${glyph(pad, 'accept')}</kbd> to start` : 'Press <kbd>Enter</kbd> to start';
    if (label !== T.label) {
      T.label = label;
      $('loading-press').innerHTML = label;
    }
    const v = document.getElementById('loading-video') as HTMLVideoElement | null;
    if (!T.film && T.t > 2.5 && v && v.readyState >= 2) {
      T.film = true;
      v.currentTime = 0;
      v.muted = true;
      void v.play().then(() => $('loading').classList.add('film')).catch(() => undefined);
    }
    if (!anyInput && !T.go) return false;
    this.title = null;
    const page = $('loading');
    page.classList.remove('ready', 'film');
    if (v) {
      v.pause();
      v.removeAttribute('src');
      v.load();
      v.remove(); // free the decoder: it is only for the first title screen
    }
    this.show('home');
    return true;
  }

  // ── loading ────────────────────────────────────────────────────────────
  setLoading(fraction: number, status: string): void {
    ($('loading-bar') as HTMLElement).style.width = `${Math.round(fraction * 100)}%`;
    $('loading-pct').textContent = `${Math.round(fraction * 100)}%`;
    $('loading-status').textContent = status;
  }

  // ── page router ────────────────────────────────────────────────────────
  private stack: PageId[] = [];
  show(id: PageId | null, back = false): void {
    const prev = this.current;
    if (prev) {
      const el = $(prev);
      el.classList.remove('on');
      el.classList.toggle('back-out', !back);
    }
    this.current = id;
    if (id) {
      const el = $(id);
      el.classList.remove('back-out');
      if (back) el.style.transform = 'translateX(-28px)';
      void el.offsetWidth; // restart the transition from the side we're coming from
      el.style.transform = '';
      el.classList.add('on');
      if (id === 'home') {
        this.refreshHome(true);
        this.heroTimer = 0;
        this.heroStart = 0;
        $('home-hero').classList.remove('gone');
      }
      if (id === 'cars') this.openCars();
      if (id === 'garage') this.buildGarage();
      if (id === 'event') this.buildEvent();
      if (id === 'results') this.refreshResults();
      if (id === 'music') this.h.music.open();
      const nav = this.navs[id];
      if (nav) {
        const prefer =
          id === 'cars'
            ? (this.track().children[this.carIndex] as HTMLElement)
            : id === 'home'
              ? (back && nav.focused && nav.focused.isConnected && nav.focused) || ($('home-menu').querySelector('.tile:not(.locked)') as HTMLElement)
              : id === 'event'
                ? $('event-start')
                : id === 'results'
                  ? $('results-next').hidden
                    ? $('results-restart')
                    : $('results-next')
                  : null;
        requestAnimationFrame(() => nav.reset(prefer));
      }
      this.renderPrompts();
    }
  }

  back(): void {
    this.h.sound('back');
    if (this.current === 'garage') this.show(this.gxFrom, true);
    else if (this.current === 'cars' || this.current === 'event' || this.current === 'music') this.show('home', true);
    else if (this.current === 'results') this.h.home();
  }

  /** true while a menu page owns the input */
  get active(): boolean {
    return this.current !== null && this.current !== 'loading';
  }
  /** pages that show the 3D car in the showroom (rather than the home drift loop) */
  get showroom(): boolean {
    return this.current === 'garage' || this.current === 'cars';
  }

  handle(a: Actions): void {
    if (!this.current) return;
    if (this.current === 'music') {
      if (this.h.music.handle(a)) return;
    } else if (this.current === 'home' && (a.musicMenu || a.triangle)) {
      this.h.music.openRequest();
      return;
    }
    const nav = this.navs[this.current];
    nav?.handle(a);
  }

  setDevice(kind: DeviceKind): void {
    if (kind === this.device) return;
    this.device = kind;
    this.h.music.setDevice(kind);
    this.renderPrompts();
  }

  private renderPrompts(): void {
    const k = this.device;
    const move = k === 'keyboard' ? '↑ ↓ ← →' : 'D-pad';
    const sel = `<span><kbd>${glyph(k, 'accept')}</kbd>Select</span>`;
    const back = `<span><kbd>${glyph(k, 'back')}</kbd>Back</span>`;
    $('home-prompts').innerHTML = `<span><kbd>${glyph(k, 'shiftDown')}</kbd><kbd>${glyph(k, 'shiftUp')}</kbd>Section</span><span><kbd>${move}</kbd>Move</span>${sel}`;
    $('hub-lb').textContent = glyph(k, 'shiftDown');
    $('hub-rb').textContent = glyph(k, 'shiftUp');
    $('cars-prompts').innerHTML = `<span><kbd>${glyph(k, 'shiftDown')}</kbd><kbd>${glyph(k, 'shiftUp')}</kbd>Change car</span>${sel}${back}`;
    $('garage-prompts').innerHTML = `<span><kbd>${glyph(k, 'shiftDown')}</kbd><kbd>${glyph(k, 'shiftUp')}</kbd>Tabs</span><span><kbd>${move}</kbd>Move</span>${sel}${back}`;
    $('event-prompts').innerHTML = `<span><kbd>${move}</kbd>Move</span>${sel}${back}`;
    $('results-prompts').innerHTML = `<span><kbd>${move}</kbd>Move</span>${sel}`;
  }

  /** Per-frame: crossfade the home key art into the live 3D drift, keep the profile current. */
  update(dt: number): void {
    void dt;
    if (this.current === 'home') {
      // real time, so a slow first few frames don't hold the key art up
      const now = performance.now() / 1000;
      if (!this.heroStart) this.heroStart = now;
      this.heroTimer = now - this.heroStart;
      if (this.heroTimer > 5.5) $('home-hero').classList.add('gone');
      this.refreshHome(false);
    }
    this.h.music.ticker(this.current === 'home');
    if (this.current === 'music') this.h.music.render();
    if (this.current === 'results') {
      this.resultsT += dt;
      if (this.resultsT > 0.5) this.refreshResults();
    }
  }
  private resultsT = 0;

  // ── event card (pre-race) ──────────────────────────────────────────────
  buildEvent(): void {
    const s = this.h.settings;
    const opts = $('event-options');
    const focusedKey = this.navs.event?.focused?.dataset.key ?? null;
    opts.innerHTML = '';
    type Item = [key: string, label: string, on: boolean, enabled: boolean, act: () => void, soon?: string];
    const row = (title: string, items: Item[]) => {
      const o = document.createElement('div');
      o.className = 'opt';
      o.innerHTML = `<span class="label">${title}</span><div class="row"></div>`;
      const r = o.querySelector('.row') as HTMLElement;
      for (const [key, label, on, enabled, act, soon] of items) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `chip${on ? ' on' : ''}`;
        b.dataset.nav = '';
        b.dataset.key = key;
        b.innerHTML = `${label}${soon ? `<span class="soon">${soon}</span>` : ''}`;
        if (!enabled) b.setAttribute('aria-disabled', 'true');
        b.addEventListener('click', () => {
          if (!enabled) return;
          act();
          this.h.save();
          this.h.sound('move');
          this.buildEvent();
        });
        r.appendChild(b);
      }
      opts.appendChild(o);
    };
    // 4D: venues (5A: the Proving Grounds and Hanagiri Pass)
    row('Venue', VENUES.map((v): Item => [`venue-${v.id}`, v.name, this.h.venueId() === v.id, v.available, () => this.h.switchVenue(v.id), v.available ? undefined : 'Phase 5']));
    // 5B: sprints and touge battles run on a venue's point-to-point routes (Hanagiri Pass)
    const routes = this.h.routes();
    if (!routes.length && (s.raceType === 'sprint' || s.raceType === 'touge')) s.raceType = 'clean';
    const onRoute = s.raceType === 'sprint' || s.raceType === 'touge';
    const route = routes.find((r) => r.id === s.route) ?? routes[0];
    row('Race', [
      ['type-clean', 'Clean race', s.raceType === 'clean', true, () => (s.raceType = 'clean')],
      ['type-pursuit', 'Pursuit race', s.raceType === 'pursuit', true, () => (s.raceType = 'pursuit')],
      ['type-sprint', 'Sprint', s.raceType === 'sprint', routes.length > 0, () => (s.raceType = 'sprint'), routes.length ? undefined : 'Mountain'],
      ['type-touge', 'Touge 1v1', s.raceType === 'touge', routes.length > 0, () => (s.raceType = 'touge'), routes.length ? undefined : 'Mountain'],
      ['type-drift', 'Drift zone', s.raceType === 'drift', true, () => (s.raceType = 'drift')],
      ['type-time', 'Time attack', s.raceType === 'time', true, () => (s.raceType = 'time')],
      ['type-elim', 'Elimination', s.raceType === 'elim', true, () => (s.raceType = 'elim')],
      ['type-traps', 'Speed traps', s.raceType === 'traps', true, () => (s.raceType = 'traps')],
    ]);
    if (onRoute && routes.length) row('Route', routes.map((r): Item => [`route-${r.id}`, `${r.name.replace(/^Hanagiri /, '')} · ${(r.len / 1000).toFixed(1)} km`, route === r, true, () => (s.route = r.id)]));
    else {
      // 5B.1: 1–3 laps of a 10 km mountain lap, 3–8 of the circuit
      const lapLen = this.h.trackShape().length;
      s.laps = fitLaps(lapLen, s.laps);
      row('Laps', lapChoices(lapLen).map((n): Item => [`laps-${n}`, String(n), s.laps === n, true, () => (s.laps = n)]));
    }
    row('Rivals', (['easy', 'medium', 'hard'] as const).map((d): Item => [`diff-${d}`, d[0].toUpperCase() + d.slice(1), s.difficulty === d, true, () => (s.difficulty = d)]));
    const wx = (w: Settings['weather']) => () => {
      s.weather = w;
      this.h.conditionsChanged();
    };
    const tod = (t: Settings['timeOfDay']) => () => {
      s.timeOfDay = t;
      this.h.conditionsChanged();
    };
    row('Weather', [
      ['wx-clear', 'Clear', s.weather === 'clear', true, wx('clear')],
      ['wx-cloudy', 'Cloudy', s.weather === 'cloudy', true, wx('cloudy')],
      ['wx-rain', 'Rain', s.weather === 'rain', true, wx('rain')],
      ['wx-snow', 'Snow', s.weather === 'snow', true, wx('snow')],
      ['wx-random', 'Random', s.weather === 'random', true, wx('random')],
    ]);
    row('Time', [
      ['tod-dusk', 'Dusk', s.timeOfDay === 'dusk', true, tod('dusk')],
      ['tod-night', 'Night', s.timeOfDay === 'night', true, tod('night')],
      ['tod-dynamic', 'Dusk to night', s.timeOfDay === 'dynamic', true, tod('dynamic')],
    ]);
    const t = this.h.trackShape();
    const runLen = onRoute && route ? route.len : t.length;
    const runs = onRoute ? (s.raceType === 'touge' ? 2 : 1) : s.laps;
    $('event-laps').textContent = onRoute ? (s.raceType === 'touge' ? '2+' : '1') : String(s.laps);
    $('event-length').innerHTML = `${(runLen / 1000).toFixed(2)}<small>km</small>`;
    $('event-laps-label').textContent = onRoute ? 'Runs' : 'Laps';
    $('event-length-label').textContent = onRoute ? 'Route length' : 'Circuit length';
    // a lap of the Proving Grounds (3.26 km) takes about 72 s; scale with the distance
    const avgRun = (({ easy: 77, medium: 72, hard: 68 } as Record<string, number>)[s.difficulty] ?? 72) * (runLen / 3257);
    $('event-duration').innerHTML = `${Math.max(1, Math.round((avgRun * runs) / 60))}<small>min</small>`;
    const wxLabel = { clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', snow: 'Snow', random: 'Random weather' }[s.weather];
    $('event-title').textContent = this.h.eventName();
    const kindLabel = s.raceType === 'pursuit' ? 'Pursuit race' : s.raceType === 'sprint' ? 'Sprint' : s.raceType === 'touge' ? 'Touge 1v1' : s.raceType in MODE_NAMES ? MODE_NAMES[s.raceType as ModeKind] : 'Circuit race';
    const dist = onRoute && route ? route.name.replace(/^Hanagiri /, '') : `${s.laps} laps`;
    $('event-mode').textContent = `${kindLabel} · ${dist} · ${wxLabel} · ${s.timeOfDay === 'night' ? 'Night' : s.timeOfDay === 'dynamic' ? 'Dusk to night' : 'Dusk'}`;
    const pace = pursuitPacing(t.length, s.laps);
    $('event-sub').textContent =
      s.raceType === 'pursuit'
        ? pace.traps < 1
          ? `Cameras and work zones a quarter of the way round lap 1 · police join ${joinText(pace)}`
          : `Lap 1 clean · cameras and work zones from lap 2 · police join ${joinText(pace)}`
        : s.raceType === 'touge'
          ? 'One on one, two rounds, roles swap · lead: pull 150 m clear · chase: get past · close at the line: a draw'
          : s.raceType === 'sprint' && route
            ? `Point to point · ${route.blurb}`
            : s.raceType in MODE_BLURB
              ? MODE_BLURB[s.raceType as ModeKind]
            : (VENUES.find((v) => v.id === this.h.venueId())?.blurb ?? 'Apex test circuit · clockwise');
    this.drawTrack();
    this.renderBoard($('event-grid'), this.h.gridRows(), false);
    const again = focusedKey ? (opts.querySelector(`[data-key="${focusedKey}"]`) as HTMLElement | null) : null;
    if (again) this.navs.event!.reset(again);
  }

  private drawTrack(): void {
    const cv = $('event-track') as HTMLCanvasElement;
    const g = cv.getContext('2d')!;
    const { pts, start } = this.h.trackShape();
    const W = cv.width;
    const H = cv.height;
    g.clearRect(0, 0, W, H);
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const [x, z] of pts) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    const pad = 50;
    const k = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxZ - minZ));
    const ox = (W - (maxX - minX) * k) / 2 - minX * k;
    const oz = (H - (maxZ - minZ) * k) / 2 - minZ * k;
    const n = pts.length;
    const P = (i: number): [number, number] => {
      const p = pts[((i % n) + n) % n];
      return [p[0] * k + ox, p[1] * k + oz];
    };
    const sec = [start, start + Math.floor(n / 3), start + Math.floor((2 * n) / 3)];
    const path = (a: number, b: number) => {
      g.beginPath();
      for (let i = a; i <= b; i++) {
        const [x, y] = P(i);
        if (i === a) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
    };
    g.lineJoin = g.lineCap = 'round';
    path(sec[0], sec[2]);
    g.strokeStyle = 'rgba(214, 228, 230, 0.78)';
    g.lineWidth = 5;
    g.stroke();
    path(sec[2], start + n);
    g.shadowColor = 'rgba(79, 209, 217, 0.9)';
    g.shadowBlur = 18;
    g.strokeStyle = '#4fd1d9';
    g.lineWidth = 6;
    g.stroke();
    g.shadowBlur = 0;
    // centre of the drawing, to push labels outwards
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i += 4) {
      const [x, y] = P(i);
      cx += x;
      cy += y;
    }
    cx /= Math.ceil(n / 4);
    cy /= Math.ceil(n / 4);
    sec.forEach((i, j) => {
      const [x, y] = P(i);
      if (j > 0) {
        g.beginPath();
        g.arc(x, y, 11, 0, Math.PI * 2);
        g.fillStyle = 'rgba(79, 209, 217, 0.25)';
        g.fill();
        g.beginPath();
        g.arc(x, y, 6, 0, Math.PI * 2);
        g.fillStyle = '#4fd1d9';
        g.fill();
      }
      const [x2, y2] = P(i + Math.floor(n / 6));
      const dx = x2 - cx, dy = y2 - cy;
      const l = Math.hypot(dx, dy) || 1;
      g.fillStyle = 'rgba(143, 165, 168, 0.95)';
      g.font = '500 22px Outfit, system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(`S${j + 1}`, x2 + (dx / l) * 30, y2 + (dy / l) * 30);
    });
    const [sx, sy] = P(start);
    const [ax, ay] = P(start + 2);
    const ang = Math.atan2(ay - sy, ax - sx) + Math.PI / 2;
    g.strokeStyle = '#eef5f5';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(sx - Math.cos(ang) * 16, sy - Math.sin(ang) * 16);
    g.lineTo(sx + Math.cos(ang) * 16, sy + Math.sin(ang) * 16);
    g.stroke();
  }

  private renderBoard(el: HTMLElement, rows: BoardRow[], results: boolean): void {
    const code = (r: BoardRow) => (r.me ? 'YOU' : r.name.replace(/^[A-Z]\.\s*/, '').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase());
    el.innerHTML =
      `<div class="lb-head"><span>Pos</span><span>Driver</span><span style="text-align:right">${results ? 'Time' : ''}</span><span style="text-align:right">${results ? 'Best lap' : ''}</span></div>` +
      rows
        .map(
          (r) =>
            `<div class="lb-row${r.me ? ' me' : ''}"><span class="p num">${r.place}</span><span class="who"><i style="background:${hex(r.color)}"></i><b>${esc(code(r))}</b><span>${esc(r.name)}</span></span>` +
            `<span class="t num">${results ? esc(r.gap ?? '') : ''}</span><span class="bl num">${results && r.best ? formatLap(r.best) : ''}</span></div>`,
        )
        .join('');
  }

  refreshResults(): void {
    this.resultsT = 0;
    const info = this.h.resultInfo();
    const ord = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
    const tg = info.touge;
    const m8 = info.mode8;
    if (m8) {
      const medal = m8.medal ? `${m8.medal[0].toUpperCase()}${m8.medal.slice(1)} medal` : 'No medal';
      $('results-title').textContent = m8.kind === 'elim' ? (info.place === 1 ? 'Last car standing' : m8.out ? `Eliminated on lap ${m8.out}` : `You finished ${ord(info.place)}`) : `${m8.name}: ${medal}`;
    } else
    $('results-title').textContent = tg ? (tg.winner === 'you' ? `Touge won ${tg.score[0]}–${tg.score[1]}` : tg.winner === 'rival' ? `Touge lost ${tg.score[0]}–${tg.score[1]}` : `Touge drawn ${tg.score[0]}–${tg.score[1]}`) : `You finished ${ord(info.place)}`;
    $('results-sub').textContent = `${this.h.eventName()} · ${VENUES.find((v) => v.id === this.h.venueId())?.name ?? 'Proving Grounds'} · ${info.dist ?? `${info.laps} laps`} · ${tg ? `vs ${tg.rival}` : `${info.field} cars`}`;
    const next = this.h.nextEventName();
    const btn = $('results-next');
    if (btn.hidden !== !next) btn.hidden = !next;
    if (next) {
      const label = `Next event: ${next}`;
      if (btn.textContent !== label) btn.textContent = label;
    }
    $('results-status').textContent = info.over ? 'Final' : 'Others still finishing';
    const total = (t: number) => {
      if (!(t > 0)) return '—';
      const m = Math.floor(t / 60);
      const sec = t - m * 60;
      return `${m}:${sec < 10 ? '0' : ''}${sec.toFixed(2)}`;
    };
    const medalCard = m8 && m8.kind !== 'elim'
      ? `<div class="stat-card"><span class="label">${esc(m8.label)}</span><b class="num" style="color:${m8.medal === 'gold' ? '#ffcf3a' : m8.medal === 'silver' ? '#cfd8dc' : m8.medal === 'bronze' ? '#e0955a' : 'var(--ink)'}">${m8.value || (info.best > 0 ? formatLap(info.best) : '—')}</b></div>` +
        (m8.kind === 'traps' ? `<div class="stat-card bounty"><span class="label">Each trap</span><small>${m8.traps.map((v, i) => `Trap ${i + 1}: ${v ? `${v} km/h` : 'missed'}`).join(' · ')}</small></div>` : '')
      : '';
    $('results-earned').innerHTML =
      medalCard +
      (tg
        ? `<div class="stat-card"><span class="label">Rounds</span><b class="num">${tg.score[0]} – ${tg.score[1]}</b></div>` +
          `<div class="stat-card bounty"><span class="label">Round by round</span><small>${tg.rounds.map((r) => esc(r)).join('<br>')}</small></div>`
        : `<div class="stat-card"><span class="label">Position</span><b class="num">${info.place} / ${info.field}</b></div>` +
          `<div class="stat-card"><span class="label">Race time</span><b class="num">${total(info.time)}</b></div>`) +
      `<div class="stat-card"><span class="label">${info.dist ? 'Best run' : 'Best lap'}</span><b class="num">${info.best > 0 ? formatLap(info.best) : '—'}</b></div>` +
      `<div class="stat-card"><span class="label">Speed points</span><b class="num" style="color:var(--accent)">+${Math.round(info.earned).toLocaleString('en-US')}</b></div>` +
      (info.bounty && info.bounty > 0
        ? `<div class="stat-card bounty"><span class="label">Pursuit bounty</span><b class="num">${Math.round(info.bounty).toLocaleString('en-US')}</b><small>${(info.bountyLog ?? []).slice(0, 4).map(([k, v]) => `${k} ${Math.round(v).toLocaleString('en-US')}`).join(' · ')}</small></div>`
        : '');
    this.renderBoard($('results-table'), this.h.resultRows(), true);
  }

  private setHero(): void {
    const tall = window.innerHeight > window.innerWidth * 1.1;
    $('home-hero').style.backgroundImage = `url("${artUrl(tall ? 'hero-9x16' : 'hero-16x9')}")`;
    $('home-hero').style.backgroundPosition = tall ? 'center top' : 'center right';
  }

  // ── home: the tile board (8B) ───────────────────────────────────────────
  private hub!: Hub;
  private buildHome(): void {
    const h = this.h;
    const s = h.settings;
    const here = h.venueId();
    const tokyoMap = assetUrl('tokyo-map');
    const venueArt: Record<string, string> = { 'proving-grounds': artUrl('load-1'), 'hanagiri-pass': artUrl('load-2'), tokyo: tokyoMap };
    const raceAs = (t: Settings['raceType']) => () => {
      s.raceType = t;
      h.save();
      this.show('event');
    };
    const routes = () => h.routes();
    const carArt = (id: string) => {
      const i = EDITIONS.findIndex((e) => e.id === id);
      return h.cardImages()[i] || artUrl('hero-16x9');
    };
    const nextUnlock = () => EDITIONS.filter((e) => e.unlock > s.speedPoints).sort((a, b) => a.unlock - b.unlock)[0];
    const owned = () => EDITIONS.filter((e) => owns(s, e.id)).length;
    const tabs: HubTab[] = [
      {
        id: 'home',
        name: 'Home',
        tiles: () => {
          const tokyo = here === 'tokyo';
          const venue = VENUES.find((v) => v.id === here);
          const t: Tile[] = [
            { id: 'roam', title: tokyo ? 'World map' : 'Free roam', sub: tokyo ? 'Drive Shibuya, Shinjuku and Minato. Set waypoints on the map (G).' : `${venue?.name ?? 'The venue'}, all to yourself`, at: [1, 1, 2, 2], tone: 'sky', icon: 'map', art: tokyo ? tokyoMap : here === 'hanagiri-pass' ? venueArt[here] : artUrl('hero-16x9'), act: () => h.freeRun() },
            { id: 'quick', title: 'Quick race', sub: `${venue?.name ?? ''} · ${s.laps} laps · 7 rivals`, at: [3, 1, 2, 1], tone: 'teal', icon: 'flag', art: artUrl('load-1'), act: raceAs('clean') },
            tokyo
              ? { id: 'spot', title: 'Hanagiri Pass', sub: 'Touge battles and sprints on a 10 km mountain road at night', at: [5, 1, 2, 2], tone: 'rose', icon: 'mountain', art: artUrl('load-2'), badge: 'Venue', act: () => h.switchVenue('hanagiri-pass') }
              : { id: 'spot', title: 'Tokyo', sub: 'New: free roam through real Tokyo, built from PLATEAU city models', at: [5, 1, 2, 2], tone: 'rose', icon: 'city', art: tokyoMap, badge: 'New', act: () => h.switchVenue('tokyo') },
            { id: 'champ', title: 'Race types', sub: 'Circuit, sprint, touge, pursuit and more', at: [3, 2, 1, 1], tone: 'amber', icon: 'trophy', act: () => this.hub.setTab(1, true) },
            { id: 'online', title: 'Online', sub: 'Up to 4 friends, AI fills the grid', at: [4, 2, 1, 1], tone: 'violet', icon: 'users', act: () => h.online() },
            { id: 'settings', title: 'Settings', at: [1, 3, 1, 1], tone: 'ink', icon: 'gear', act: () => h.openSettings() },
            { id: 'music', title: 'Music', at: [2, 3, 1, 1], tone: 'lime', icon: 'music', act: () => this.show('music') },
            { id: 'garage', title: 'Garage', sub: 'Paint, livery, wheels', at: [3, 3, 1, 1], tone: 'amber', icon: 'garage', act: () => this.openGarage() },
            { id: 'drift', title: 'Drift zone', at: [4, 3, 1, 1], tone: 'rose', icon: 'drift', act: raceAs('drift') },
            { id: 'photo', title: 'Photo mode', at: [5, 3, 1, 1], tone: 'sky', icon: 'camera', act: () => h.photo(false) },
            { id: 'drone', title: 'Drone mode', at: [6, 3, 1, 1], tone: 'teal', icon: 'drone', act: () => h.photo(true) },
          ];
          return t;
        },
      },
      {
        id: 'race',
        name: 'Race',
        tiles: () => {
          const rt = routes();
          const mtn = rt.length > 0;
          return [
            { id: 'r-circuit', title: 'Circuit race', sub: '7 rivals, laps of the circuit', at: [1, 1, 2, 2], tone: 'teal', icon: 'flag', art: artUrl('load-1'), act: raceAs('clean') },
            { id: 'r-pursuit', title: 'Pursuit', sub: 'Police, roadblocks and spike strips', at: [3, 1, 2, 1], tone: 'sky', icon: 'shield', art: artUrl('title'), act: raceAs('pursuit') },
            { id: 'r-sprint', title: 'Sprint', sub: 'Point to point', at: [5, 1, 1, 1], tone: 'amber', icon: 'speed', locked: mtn ? undefined : 'Hanagiri Pass', act: raceAs('sprint') },
            { id: 'r-touge', title: 'Touge 1v1', sub: 'Lead and chase', at: [6, 1, 1, 1], tone: 'rose', icon: 'mountain', locked: mtn ? undefined : 'Hanagiri Pass', act: raceAs('touge') },
            { id: 'r-drift', title: 'Drift zone', sub: 'Score points sliding', at: [3, 2, 1, 1], tone: 'rose', icon: 'drift', act: raceAs('drift') },
            { id: 'r-time', title: 'Time attack', sub: 'You against the clock', at: [4, 2, 1, 1], tone: 'lime', icon: 'timer', act: raceAs('time') },
            { id: 'r-elim', title: 'Elimination', sub: 'Last car out each lap', at: [5, 2, 1, 1], tone: 'violet', icon: 'elim', act: raceAs('elim') },
            { id: 'r-speed', title: 'Speed traps', sub: 'Fastest through the cameras', at: [6, 2, 1, 1], tone: 'amber', icon: 'gauge', act: raceAs('traps') },
            ...VENUES.map(
              (v, i): Tile => ({
                id: `v-${v.id}`,
                title: v.name,
                sub: v.id === here ? 'You are here' : 'Switch venue (reloads)',
                at: [1 + i * 2, 3, 2, 1],
                tone: v.id === here ? 'teal' : 'ink',
                icon: v.id === 'tokyo' ? 'city' : v.id === 'hanagiri-pass' ? 'mountain' : 'flag',
                art: venueArt[v.id],
                badge: v.id === here ? 'Here' : undefined,
                locked: v.available ? undefined : 'Coming',
                act: () => (v.id === here ? h.race() : h.switchVenue(v.id)),
              }),
            ),
          ];
        },
      },
      {
        id: 'cars',
        name: 'Cars',
        tiles: () => {
          const cur = s.loadout.edition;
          const t: Tile[] = [
            { id: 'c-change', title: 'Change car', sub: `${fullName(cur)} · ${editionById(cur).name}`, at: [1, 1, 2, 2], tone: 'amber', icon: 'car', art: carArt(cur), act: () => this.show('cars') },
            { id: 'c-paint', title: 'Paint & livery', sub: 'Colour, stripes, prints, reflections', at: [3, 1, 2, 1], tone: 'rose', icon: 'paint', act: () => this.openGarage('exterior') },
            { id: 'c-wheels', title: 'Wheels & brakes', at: [5, 1, 1, 1], tone: 'ink', icon: 'wheel', act: () => this.openGarage('wheels') },
            { id: 'c-perf', title: 'Performance', value: `${perfOf(cur, s.upgrades?.[modelOf(cur).id]).cls} ${perfOf(cur, s.upgrades?.[modelOf(cur).id]).pi}`, at: [6, 1, 1, 1], tone: 'violet', icon: 'gauge', act: () => this.openGarage('performance') },
            { id: 'c-lights', title: 'Underglow', at: [3, 2, 1, 1], tone: 'sky', icon: 'bolt', act: () => this.openGarage('lights') },
            { id: 'c-ups', title: 'Upgrades', sub: 'Engine, turbo, tyres, brakes, weight, aero', at: [4, 2, 1, 1], tone: 'lime', icon: 'bolt', act: () => this.openGarage('up-engine') },
            { id: 'c-shop', title: 'Autoshow', sub: `${Math.floor(s.credits ?? 0).toLocaleString('en-US')} CR to spend`, at: [5, 2, 2, 1], tone: 'amber', icon: 'car', act: () => this.show('cars') },
          ];
          EDITIONS.slice(0, 6).forEach((e, i) => {
            const lk = lockText(s, e.id);
            const locked = !!lk;
            t.push({
              id: `c-ed-${e.id}`,
              title: modelOf(e.id).name.endsWith(e.name) ? modelOf(e.id).name : `${modelOf(e.id).name} ${e.name}`,
              sub: lk ?? e.tagline,
              at: [1 + i, 3, 1, 1],
              tone: e.id === cur ? 'teal' : 'ink',
              icon: 'car',
              art: carArt(e.id),
              badge: e.id === cur ? 'In use' : undefined,
              locked: lk ?? undefined,
              act: () => {
                this.pickEdition(e.id);
                this.hub.render(`c-ed-${e.id}`);
              },
            });
          });
          return t;
        },
      },
      {
        id: 'online',
        name: 'Online',
        tiles: () => {
          const net = h.onlineInfo();
          const live = net.status === 'online';
          return [
            { id: 'o-play', title: 'Online with friends', sub: 'Host a room or join with a link. Up to 4 players; AI fills the rest of the grid.', at: [1, 1, 3, 2], tone: 'violet', icon: 'users', art: artUrl('hero-16x9'), badge: live ? `${net.players} online` : undefined, act: () => h.online() },
            { id: 'o-status', title: live ? (net.host ? 'You are hosting' : 'Connected') : 'Offline', sub: live ? `${net.players} in the room` : 'Not in a room', at: [4, 1, 1, 1], tone: live ? 'lime' : 'ink', icon: 'globe', act: () => h.online() },
            { id: 'o-roam', title: 'Online free roam', sub: 'Drive Tokyo together', at: [5, 1, 2, 1], tone: 'sky', icon: 'city', locked: 'Later phase' },
            { id: 'o-name', title: s.name, sub: 'Your driver name (click to change)', at: [4, 2, 3, 1], tone: 'teal', icon: 'user', act: () => $('home-driver').click() },
            { id: 'o-touge', title: 'Touge with a friend', sub: 'Hanagiri Pass, lead and chase', at: [1, 3, 2, 1], tone: 'rose', icon: 'mountain', locked: routes().length ? undefined : 'Hanagiri Pass', act: () => h.online() },
            { id: 'o-pursuit', title: 'Pursuit with friends', sub: 'Run from the police together', at: [3, 3, 2, 1], tone: 'sky', icon: 'shield', act: () => h.online() },
            { id: 'o-settings', title: 'Controls & sound', at: [5, 3, 2, 1], tone: 'ink', icon: 'gear', act: () => h.openSettings() },
          ];
        },
      },
      {
        id: 'progress',
        name: 'Progress',
        tiles: () => {
          const nu = nextUnlock();
          const prevU = EDITIONS.filter((e) => e.unlock <= s.speedPoints).reduce((m, e) => Math.max(m, e.unlock), 0);
          return [
            { id: 'p-sp', title: 'Speed points', sub: 'Earned in every race: place, clean laps, drifts, bounties', value: Math.floor(s.speedPoints).toLocaleString('en-US'), at: [1, 1, 2, 2], tone: 'amber', icon: 'bolt', act: () => h.race() },
            { id: 'p-next', title: nu ? `Next: ${modelOf(nu.id).name} ${nu.name}` : 'Every car unlocked', sub: nu ? `${Math.max(0, nu.unlock - s.speedPoints).toLocaleString('en-US')} SP to go` : 'Nothing left to unlock', at: [3, 1, 2, 1], tone: 'violet', icon: 'key', art: nu ? carArt(nu.id) : undefined, bar: nu ? (s.speedPoints - prevU) / Math.max(1, nu.unlock - prevU) : 1, act: () => this.show('cars') },
            { id: 'p-best', title: 'Best lap', value: formatLap(s.bestLap), at: [5, 1, 1, 1], tone: 'teal', icon: 'timer', act: () => h.race() },
            { id: 'p-cars', title: 'Cars owned', value: `${owned()} / ${EDITIONS.length}`, at: [6, 1, 1, 1], tone: 'sky', icon: 'car', bar: owned() / EDITIONS.length, act: () => this.show('cars') },
            { id: 'p-class', title: 'Your car', value: `${perfOf(s.loadout.edition).cls} ${perfOf(s.loadout.edition).pi}`, at: [3, 2, 1, 1], tone: 'rose', icon: 'gauge', act: () => this.openGarage('performance') },
            { id: 'p-stats', title: 'Game stats', at: [4, 2, 1, 1], tone: 'lime', icon: 'chart', act: () => this.openGarage('stats') },
            { id: 'p-venues', title: 'Venues', value: `${VENUES.filter((v) => v.available).length}`, at: [5, 2, 2, 1], tone: 'ink', icon: 'globe', act: () => this.hub.setTab(1, true) },
            { id: 'p-tips', title: 'How to earn more', sub: TIPS_PLAIN[Math.floor(Date.now() / 60000) % TIPS_PLAIN.length], at: [1, 3, 6, 1], tone: 'teal', icon: 'star', act: () => h.race() },
          ];
        },
      },
    ];
    this.hub = new Hub($('hub-tabs'), $('home-menu'), tabs);
    this.hub.onSound = (k) => this.h.sound(k);
    this.hub.onRender = (el) => {
      if (this.current === 'home') requestAnimationFrame(() => this.navs.home?.reset(el));
    };
    $('hub-lb').addEventListener('click', () => this.hub.step(-1));
    $('hub-rb').addEventListener('click', () => this.hub.step(1));
    this.hub.render();
    // driver name: click to edit
    $('home-driver').addEventListener('click', () => {
      const b = $('home-name');
      if (b.querySelector('input')) return;
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 14;
      input.id = 'home-name-input';
      input.value = this.h.settings.name;
      input.style.cssText = 'font:inherit;color:inherit;background:transparent;border:0;border-bottom:1.5px solid var(--accent);width:120px;padding:0;outline:none;-webkit-user-select:text;user-select:text';
      b.textContent = '';
      b.appendChild(input);
      input.focus();
      input.select();
      const done = () => {
        this.h.settings.name = input.value.replace(/[^\w .\-]/g, '').trim().slice(0, 14) || 'Driver';
        this.h.save();
        b.textContent = this.h.settings.name;
        this.profileCache = '';
      };
      input.addEventListener('blur', done);
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter' || e.key === 'Escape') input.blur();
      });
    });
  }

  private refreshHome(force: boolean): void {
    const s = this.h.settings;
    const net = this.h.onlineInfo();
    const key = [s.name, s.speedPoints, s.credits, JSON.stringify(s.upgrades?.[modelOf(s.loadout.edition).id] ?? {}), s.bestLap, net.status, net.players, s.loadout.edition, s.loadout.paint, s.loadout.customColor].join('|');
    if (!force && key === this.profileCache) return;
    const first = this.profileCache === '';
    this.profileCache = key;
    if (!$('home-name').querySelector('input')) $('home-name').textContent = s.name;
    $('hub-av').textContent = (s.name.trim()[0] ?? 'D').toUpperCase();
    $('home-sp').textContent = Math.floor(s.credits ?? 0).toLocaleString('en-US');
    $('home-best').textContent = formatLap(s.bestLap);
    const live = net.status === 'online';
    $('home-net').innerHTML = `<i class="dot${live ? ' live' : ''}"></i>${live ? `${net.players} online${net.host ? ' · host' : ''}` : net.status === 'connecting' ? 'Connecting' : 'Offline'}`;
    const e = editionById(s.loadout.edition);
    const p = perfOf(e.id, s.upgrades?.[modelOf(e.id).id]);
    const pi = $('hub-pi');
    pi.style.setProperty('--pi', CLASS_COLOURS[p.cls] ?? '#ffb020');
    pi.innerHTML = `<b>${p.cls}</b><span>${p.pi}</span>`;
    $('hub-carname').textContent = `${fullName(e.id)} · ${e.name}`;
    // numbers on the tiles (not on the first fill: the grid was just built)
    if (!first && !force && this.hub && this.hub.tabId !== 'home' && this.hub.tabId !== 'race') this.hub.render(this.navs.home?.focused?.dataset.tile ?? null);
  }

  /** 8B: pick an edition from a tile (if it's unlocked) */
  private pickEdition(id: string): void {
    const e = editionById(id);
    if (!owns(this.h.settings, id)) return;
    const l = this.h.settings.loadout;
    if (l.edition === id) return;
    Object.assign(l, { edition: id, paint: null, customColor: null, finish: null, rim: null, caliper: null, underglow: null, sat: null, refl: null, style: null, styleColor: null, print: null });
    this.saveLook();
    this.refreshHome(true);
  }

  // ── car select ─────────────────────────────────────────────────────────
  private track(): HTMLElement {
    return $('cars-track');
  }

  private buildCars(): void {
    const track = this.track();
    track.innerHTML = '';
    $('cars-count').textContent = CAR_MODELS.length > 1 ? `${CAR_MODELS.length} cars · ${EDITIONS.length} editions` : `${EDITIONS.length} editions`;
    EDITIONS.forEach((e, i) => {
      const st = statsOf(e.id);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'card';
      card.innerHTML =
        `<div class="shot"><span class="ed">${esc(e.name)} edition</span></div>` +
        `<div class="body"><div><h3>${esc(fullName(e.id))}<br>${esc(e.name)}</h3><div class="tag">${esc(e.tagline)}</div></div>` +
        `<div class="meta"><span class="label">Nr.</span><span class="label">Livery</span><span class="label">Finish</span>` +
        `<span class="n num">${e.number}</span><span class="v">${esc(e.color !== undefined ? e.name : PAINTS[e.paint].name)}</span><span class="v">${esc(FINISHES.find((f) => f.id === e.finish)!.name)}</span></div>` +
        `<div class="stats">${(
          [
            ['Power', st.power],
            ['Top speed', st.topSpeed],
            ['Grip', st.grip],
            ['Nitrous', st.nitro],
            ['Weight', st.weight],
          ] as [string, number][]
        )
          .map(([l, v]) => `<div class="stat"><span>${l}</span><span class="b"><i style="width:${Math.round(v * 100)}%"></i></span></div>`)
          .join('')}</div>` +
        `<div class="foot"><span class="badge" data-badge></span><span class="icon-btn accent" aria-hidden="true">${CHEV}</span></div></div>`;
      card.addEventListener('click', () => {
        if (i !== this.carIndex) {
          this.carIndex = i;
          this.h.sound('move');
          this.layoutCars();
        } else this.slide(1);
      });
      card.addEventListener('adjust', (ev) => this.slide((ev as CustomEvent<number>).detail));
      track.appendChild(card);
    });
    const dots = $('cars-dots');
    dots.innerHTML = EDITIONS.map(() => '<i></i>').join('');
  }

  private openCars(): void {
    this.carIndex = Math.max(0, EDITIONS.findIndex((e) => e.id === this.h.settings.loadout.edition));
    const imgs = this.h.cardImages();
    this.track().querySelectorAll<HTMLElement>('.card .shot').forEach((el, i) => {
      if (imgs[i]) el.style.backgroundImage = `url("${imgs[i]}")`;
    });
    this.layoutCars();
    // once the page is on screen the cards have their real places: centre again, without sliding
    requestAnimationFrame(() => {
      const t = this.track();
      t.style.transition = 'none';
      this.layoutCars();
      requestAnimationFrame(() => (t.style.transition = ''));
    });
  }

  private slide(dir: number): void {
    const n = EDITIONS.length;
    const next = Math.max(0, Math.min(n - 1, this.carIndex + dir));
    if (next === this.carIndex) return;
    this.carIndex = next;
    this.h.sound('move');
    this.layoutCars();
  }

  private layoutCars(): void {
    const track = this.track();
    const cards = Array.from(track.children) as HTMLElement[];
    const chosen = this.h.settings.loadout.edition;
    cards.forEach((c, i) => {
      const on = i === this.carIndex;
      c.classList.toggle('current', on);
      if (on) {
        c.dataset.nav = '';
        c.dataset.adjust = '';
      } else {
        delete c.dataset.nav;
        delete c.dataset.adjust;
      }
      const e = EDITIONS[i];
      const badge = c.querySelector('[data-badge]') as HTMLElement;
      const lock = lockText(this.h.settings, e.id);
      badge.className = 'badge' + (e.id === chosen ? ' live' : lock ? ' locked' : '');
      badge.textContent = e.id === chosen ? 'In use' : lock ? (lock.endsWith('CR') ? lock : `${lock} to unlock`) : 'Owned';
    });
    // centre the current card
    const card = cards[this.carIndex];
    if (card) {
      // 9B: from where the card is now (the track may be wider than the screen many times over)
      const wrap = track.parentElement!.getBoundingClientRect();
      const r = card.getBoundingClientRect();
      const cur = parseFloat((track.style.transform.match(/-?[\d.]+/) ?? ['0'])[0]) || 0;
      const shown = new DOMMatrixReadOnly(getComputedStyle(track).transform === 'none' ? undefined : getComputedStyle(track).transform).m41;
      const x = cur - (r.left + r.width / 2 - (wrap.left + wrap.width / 2)) - (cur - shown);
      track.style.transform = `translateX(${x}px)`;
    }
    $('cars-dots').querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i === this.carIndex));
    const e = EDITIONS[this.carIndex];
    $('cars-sub').textContent = `${fullName(e.id)} · ${e.name} edition · ${perfOf(e.id).cls} ${perfOf(e.id).pi}`;
    // 9B: the main button buys the car when it is for sale
    const lock = lockText(this.h.settings, e.id);
    const btn = $('cars-choose');
    const cr = this.h.settings.credits ?? 0;
    btn.textContent = !lock ? 'Drive this car' : lock.endsWith('CR') ? (cr >= (e.price ?? 0) ? `Buy · ${lock}` : `${lock} · you have ${Math.floor(cr).toLocaleString('en-US')}`) : `Locked · ${lock}`;
    btn.classList.toggle('primary', !lock || (lock.endsWith('CR') && cr >= (e.price ?? 0)));
    const nav = this.navs.cars;
    if (nav && nav.focused && nav.focused.classList.contains('card') && nav.focused !== card) nav.focus(card, false);
  }

  /** Make the carousel's current edition the player's car. */
  private chooseEdition(announce: boolean): void {
    const e = EDITIONS[this.carIndex];
    if (!owns(this.h.settings, e.id)) return;
    const l = this.h.settings.loadout;
    if (l.edition !== e.id) {
      // a different edition comes in its own livery
      Object.assign(l, { edition: e.id, paint: null, customColor: null, finish: null, rim: null, caliper: null, underglow: null, sat: null, refl: null, style: null, styleColor: null, print: null });
      this.saveLook();
    }
    if (announce) this.h.sound('accept');
  }

  // ── garage ─────────────────────────────────────────────────────────────
  private saveLook(): void {
    this.h.save();
    this.h.lookChanged();
    this.profileCache = '';
  }

  // ── garage (8C): sections on the left, the car in the middle, tuning on the right ──
  private gxSection = 'paint';
  private gxTab = -1;

  /** 9B: an upgrade's page: its levels with what each costs and does to the car's class */
  private partSection(groups: HTMLElement, sec: (t: string, v?: string) => HTMLElement, id: PartId, edition: string, metrics: (p: HTMLElement, after?: Upgrades) => void): void {
    const st = this.h.settings;
    const model = modelOf(edition).id;
    const ups = st.upgrades?.[model] ?? {};
    const part = partById(id);
    const now = ups[id] ?? 0;
    const price = editionById(edition).price || 120000;
    const pi0 = perfOf(edition, ups);
    const head = sec(part.group, part.name);
    head.insertAdjacentHTML('beforeend', `<div class="gx-text">${esc(part.blurb)}</div>`);
    const preview = this.gxPreview && this.gxPreview[0] === id ? this.gxPreview[1] : now;
    const after: Upgrades = { ...ups, [id]: preview };
    const pi1 = perfOf(edition, after);
    const m = sec('Performance', `${pi0.cls} ${pi0.pi}${pi1.pi !== pi0.pi ? ` → ${pi1.cls} ${pi1.pi}` : ''}`);
    metrics(m, preview !== now ? after : undefined);
    const lv = sec('Levels', `${Math.floor(st.credits ?? 0).toLocaleString('en-US')} CR`);
    const list = document.createElement('div');
    list.className = 'gx-levels';
    part.levels.forEach((L, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.nav = '';
      b.dataset.key = `lv-${id}-${i}`;
      let cost = 0;
      if (i > now) for (let k = now + 1; k <= i; k++) cost += partCost(part, k, price);
      else for (let k = i + 1; k <= now; k++) cost -= Math.round(partCost(part, k, price) / 2);
      const p = perfOf(edition, { ...ups, [id]: i });
      const afford = cost <= (st.credits ?? 0);
      b.className = `gx-level${i === now ? ' on' : ''}${!afford ? ' dear' : ''}`;
      b.innerHTML = `<span class="pips">${part.levels.map((_, k) => `<i class="${k <= i && k > 0 ? 'f' : ''}"></i>`).join('').slice(0)}</span><b>${esc(L.name)}</b><small>${i === now ? 'Fitted' : cost > 0 ? `${cost.toLocaleString('en-US')} CR` : cost < 0 ? `+${(-cost).toLocaleString('en-US')} CR back` : 'Free'}</small><em>${p.cls} ${p.pi}</em>`;
      b.addEventListener('focus', () => {
        if (this.gxPreview?.[0] === id && this.gxPreview[1] === i) return;
        this.gxPreview = [id, i];
        const keep = b.dataset.key;
        this.buildGarage();
        const again = $('garage-groups').querySelector<HTMLElement>(`[data-key="${keep}"]`);
        if (again) this.navs.garage?.reset(again);
      });
      b.addEventListener('click', () => {
        if (i === now) return;
        if (fitPart(st, model, id, i, price)) {
          this.h.save();
          this.h.sound('accept');
          this.gxPreview = null;
          this.buildGarage();
          this.refreshHome(true);
        } else this.h.sound('back');
      });
      list.appendChild(b);
    });
    lv.appendChild(list);
  }
  private gxPreview: [PartId, number] | null = null;

  /** 9B: back to stock parts (half the money back) */
  private stockParts(): void {
    const st = this.h.settings;
    const ed = st.loadout.edition;
    const model = modelOf(ed).id;
    const price = editionById(ed).price || 120000;
    for (const p of PARTS) fitPart(st, model, p.id, 0, price);
    this.h.save();
    this.h.sound('accept');
    this.buildGarage();
  }
  private gxWired = false;
  /** open the garage on a section (exterior, wheels, lights, performance, stats, driver, help) */
  private gxFrom: PageId = 'cars';
  openGarage(section = 'paint'): void {
    this.gxSection = section === 'exterior' ? 'paint' : section;
    this.gxTab = -1;
    this.gxPreview = null;
    this.gxFrom = this.current === 'home' ? 'home' : 'cars';
    this.show('garage');
  }

  private wireGarage(): void {
    if (this.gxWired) return;
    this.gxWired = true;
    const q = $('gx-search') as HTMLInputElement;
    q.addEventListener('input', () => this.filterGarageNav(q.value));
    q.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const first = $('gx-navlist').querySelector<HTMLElement>('.gx-tile:not([hidden])');
        first?.click();
        q.blur();
      } else if (e.key === 'Escape') q.blur();
    });
    q.closest('label')!.setAttribute('data-nav', '');
    q.closest('label')!.addEventListener('click', () => q.focus());
    $('gx-random').addEventListener('click', () => {
      this.randomLook();
      this.h.sound('accept');
    });
    // turn the car by dragging across the showroom
    const drag = $('gx-drag');
    let down: number | null = null;
    drag.addEventListener('pointerdown', (e) => {
      down = e.clientX;
      drag.setPointerCapture(e.pointerId);
    });
    drag.addEventListener('pointermove', (e) => {
      if (down === null) return;
      this.h.garageOrbit?.((e.clientX - down) * -0.008);
      down = e.clientX;
    });
    drag.addEventListener('pointerup', () => (down = null));
  }

  private filterGarageNav(text: string): void {
    const t = text.trim().toLowerCase();
    $('gx-navlist').querySelectorAll<HTMLElement>('.gx-item, .gx-tile').forEach((el) => {
      el.hidden = !!t && !(el.dataset.words ?? '').includes(t);
    });
  }

  private randomLook(): void {
    const l = this.h.settings.loadout;
    const r = (n: number) => Math.floor(Math.random() * n);
    const hsl = (h: number, s: number, v: number) => {
      const c = new Color().setHSL(h, s, v);
      return c.getHex();
    };
    l.customColor = Math.random() < 0.7 ? hsl(Math.random(), 0.55 + Math.random() * 0.4, 0.28 + Math.random() * 0.34) : null;
    if (l.customColor === null) l.paint = r(PAINTS.length);
    l.finish = FINISHES[r(FINISHES.length)].id;
    l.style = Math.random() < 0.75 ? 1 + r(STYLES.length - 1) : 0;
    l.styleColor = STYLE_COLOURS[r(STYLE_COLOURS.length)];
    l.print = Math.random() < 0.5 ? r(PRINTS.length) : 0;
    l.rim = RIM_COLOURS[r(RIM_COLOURS.length)];
    l.caliper = CALIPER_COLOURS[r(CALIPER_COLOURS.length)];
    l.sat = 1;
    l.refl = 0.8 + Math.random() * 0.6;
    this.saveLook();
    this.buildGarage();
  }

  private buildGarage(): void {
    this.wireGarage();
    const l: Loadout = this.h.settings.loadout;
    const s = this.h.settings;
    const e = editionById(l.edition);
    const look = lookOf(l);
    const rar = rarityOf(e.id);
    $('garage-edition').textContent = fullName(e.id);
    $('gx-ed').textContent = `${e.name} edition · Nr. ${e.number} · ${perfOf(e.id, s.upgrades?.[modelOf(e.id).id]).cls} ${perfOf(e.id, s.upgrades?.[modelOf(e.id).id]).pi}`;
    const rb = $('gx-rarity');
    rb.textContent = rar.name;
    rb.style.setProperty('--rar', rar.tone);
    $('gx-sp').textContent = Math.floor(s.credits ?? 0).toLocaleString('en-US');
    $('gx-owned').textContent = `${EDITIONS.filter((x) => owns(s, x.id)).length}/${EDITIONS.length}`;

    // left (9B): a Forza-style grid of icon tiles in tabs (Customize · Upgrades · More); the tile's
    // options open in the panel beside it
    type Sec = [id: string, label: string, icon: string, words: string, act?: () => void];
    const ups = s.upgrades?.[modelOf(e.id).id] ?? {};
    const TABS: [string, Sec[]][] = [
      ['Customize', [
        ['paint', 'Paint body', 'spray', 'paint colour saturation reflection material metallic matte pearl gloss'],
        ['livery', 'Livery', 'paint', 'livery style stripe two-tone fade'],
        ['prints', 'Prints', 'star', 'print number speed lines checker decal'],
        ['wheels', 'Rims', 'wheel', 'wheels rims'],
        ['calipers', 'Brake calipers', 'brake', 'brakes calipers'],
        ['lights', 'Underglow', 'bolt', 'lights underglow neon'],
        ['random', 'Random look', 'dice', 'random', () => this.randomLook()],
        ['reset', 'Factory look', 'reset', 'default reset factory', () => $('garage-reset').click()],
        ['photo', 'Turntable', 'turn', 'turntable spin rotate', () => (this.h.garageSpin?.(!(this.h.garageSpin?.() ?? true)), this.buildGarage())],
      ]],
      ['Upgrades', [
        ...PARTS.map((p): Sec => [`up-${p.id}`, p.name, p.icon, `upgrade ${p.group.toLowerCase()} ${p.name.toLowerCase()} ${p.blurb.toLowerCase()}`]),
        ['performance', 'Performance', 'gauge', 'performance stats class pi'],
        ['upreset', 'Stock parts', 'reset', 'stock reset upgrades', () => this.stockParts()],
      ]],
      ['More', [
        ['shop', 'Autoshow', 'car', 'shop buy change car autoshow', () => this.show('cars')],
        ['driver', 'Driver', 'user', 'driver character name profile'],
        ['stats', 'Game stats', 'chart', 'game stats records best lap speed points credits'],
        ['help', 'Help', 'help', 'help faq how controls'],
        ['settings', 'Settings', 'gear', 'settings options controls graphics', () => this.h.openSettings()],
      ]],
    ];
    if (!TABS.some(([, l]) => l.some((x) => x[0] === this.gxSection))) this.gxSection = 'paint';
    const tabOf = TABS.findIndex(([, l]) => l.some((x) => x[0] === this.gxSection));
    if (this.gxTab < 0 || this.gxTab >= TABS.length) this.gxTab = tabOf;
    const ico = (k: string) => `<svg viewBox="0 0 24 24">${HUB_ICONS[k] ?? GX_ICONS[k] ?? ''}</svg>`;
    const list = $('gx-navlist');
    list.innerHTML = '';
    const tabs = document.createElement('div');
    tabs.className = 'gx-tabs';
    TABS.forEach(([name], i) => {
      const t = document.createElement('button');
      t.type = 'button';
      t.className = 'gx-tab' + (i === this.gxTab ? ' on' : '');
      t.textContent = name;
      t.addEventListener('click', () => {
        this.gxTab = i;
        this.h.sound('move');
        this.buildGarage();
      });
      tabs.appendChild(t);
    });
    list.appendChild(tabs);
    const head = document.createElement('div');
    head.className = 'gx-head';
    head.id = 'gx-head';
    list.appendChild(head);
    const gridEl = document.createElement('div');
    gridEl.className = 'gx-tiles';
    list.appendChild(gridEl);
    const all = TABS.flatMap(([, l]) => l);
    for (const [id, label, icon, words, act] of TABS[this.gxTab][1]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gx-tile' + (id === this.gxSection ? ' on' : '');
      b.dataset.nav = '';
      b.dataset.key = `sec-${id}`;
      b.dataset.words = `${label.toLowerCase()} ${words}`;
      b.dataset.label = label;
      const lvl = id.startsWith('up-') ? ups[id.slice(3) as PartId] ?? 0 : -1;
      const part = id.startsWith('up-') ? partById(id.slice(3) as PartId) : null;
      b.innerHTML = ico(icon) + (part ? `<i class="lv">${lvl ? part.levels[lvl].name : 'Stock'}</i>` : '') + (act ? '' : '');
      b.addEventListener('click', () => {
        if (act) return act();
        this.gxSection = id;
        this.h.sound('move');
        this.buildGarage();
      });
      const show = () => (head.textContent = label);
      b.addEventListener('focus', show);
      b.addEventListener('mouseenter', show);
      b.addEventListener('pointerleave', () => (head.textContent = all.find((x) => x[0] === this.gxSection)?.[1] ?? label));
      gridEl.appendChild(b);
    }
    head.textContent = all.find((x) => x[0] === this.gxSection)?.[1] ?? 'Garage';
    $('gx-rail').innerHTML = '';
    this.filterGarageNav(($('gx-search') as HTMLInputElement).value);
    $('gx-section').textContent = all.find((x) => x[0] === this.gxSection)?.[1] ?? 'Garage';

    const groups = $('garage-groups');
    const focusedKey = this.navs.garage?.focused?.dataset.key ?? null;
    groups.innerHTML = '';
    const sec = (title: string, value = ''): HTMLElement => {
      const g = document.createElement('div');
      g.className = 'gx-sec';
      g.innerHTML = `<div class="hd"><span class="label">${title}</span><em>${esc(value)}</em></div>`;
      groups.appendChild(g);
      return g;
    };
    const redo = () => {
      this.saveLook();
      this.h.sound('accept');
      this.buildGarage();
    };
    const swatch = (row: HTMLElement, key: string, color: number | null, on: boolean, label: string, pick: () => void, cls = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `swatch ${cls}${on ? ' on' : ''}`;
      b.dataset.nav = '';
      b.dataset.key = key;
      b.title = label;
      b.setAttribute('aria-label', label);
      if (color !== null) b.style.background = hex(color);
      b.addEventListener('click', () => {
        pick();
        redo();
      });
      row.appendChild(b);
      return b;
    };
    const grid = (parent: HTMLElement) => {
      const r = document.createElement('div');
      r.className = 'gx-sw';
      parent.appendChild(r);
      return r;
    };
    /** a slider 0..max (shown as %), left / right step it */
    const slider = (parent: HTMLElement, key: string, value: number, max: number, set: (v: number) => void) => {
      const w = document.createElement('div');
      w.className = 'gx-slider';
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.min = '0';
      inp.max = String(Math.round(max * 100));
      inp.step = '1';
      inp.value = String(Math.round(value * 100));
      inp.dataset.nav = '';
      inp.dataset.adjust = '';
      inp.dataset.key = key;
      const out = document.createElement('b');
      const paint = () => {
        const p = (+inp.value / +inp.max) * 100;
        inp.style.setProperty('--p', `${p}%`);
        out.textContent = `${inp.value}%`;
      };
      paint();
      inp.addEventListener('input', () => {
        paint();
        set(+inp.value / 100);
        this.saveLook();
      });
      inp.addEventListener('adjust', (ev) => {
        inp.value = String(Math.max(0, Math.min(+inp.max, +inp.value + (ev as CustomEvent<number>).detail * 5)));
        paint();
        set(+inp.value / 100);
        this.saveLook();
        this.h.sound('move');
      });
      w.append(inp, out);
      parent.appendChild(w);
    };
    /** a dropdown-like picker: click for the next, left / right to step */
    const select = (parent: HTMLElement, key: string, names: string[], at: number, set: (i: number) => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gx-select';
      b.dataset.nav = '';
      b.dataset.adjust = '';
      b.dataset.key = key;
      b.innerHTML = `<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg><span>${esc(names[at])}</span><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>`;
      const go = (d: number) => {
        set((at + d + names.length) % names.length);
        redo();
      };
      b.addEventListener('click', (ev) => {
        const r = b.getBoundingClientRect();
        go((ev as MouseEvent).clientX && (ev as MouseEvent).clientX < r.left + r.width * 0.3 ? -1 : 1);
      });
      b.addEventListener('adjust', (ev) => go((ev as CustomEvent<number>).detail));
      parent.appendChild(b);
    };
    const metrics = (parent: HTMLElement, after?: Upgrades) => {
      const st = statsOf(e.id, ups);
      const st2 = after ? statsOf(e.id, after) : null;
      const rows: [string, number][] = [
        ['Acceleration', st.power],
        ['Speed', st.topSpeed],
        ['Controllability', st.grip],
        ['Strength', 0.35 + st.weight * 0.6],
        ['Nitrous', st.nitro],
      ];
      parent.insertAdjacentHTML(
        'beforeend',
        rows
          .map(([n, v], k) => {
            const v2 = st2 ? [st2.power, st2.topSpeed, st2.grip, 0.35 + st2.weight * 0.6, st2.nitro][k] : v;
            const up = Math.min(1, v2) - Math.min(1, v);
            return `<div class="gx-metric"><span>${n}</span><span class="b"><i style="width:${Math.round(Math.min(1, v) * 100)}%"></i>${up > 0.002 ? `<em class="gain" style="left:${Math.round(Math.min(1, v) * 100)}%;width:${Math.round(up * 100)}%"></em>` : up < -0.002 ? `<em class="loss" style="left:${Math.round(Math.min(1, v2) * 100)}%;width:${Math.round(-up * 100)}%"></em>` : ''}</span><b>${(Math.min(1, v2) * 10).toFixed(1)}</b></div>`;
          })
          .join(''),
      );
    };

    const S = this.gxSection;
    if (S.startsWith('up-')) {
      this.partSection(groups, sec, S.slice(3) as PartId, e.id, metrics);
    } else if (S === 'paint') {
      // paint
      const factory = l.customColor === null && l.paint === null && e.color !== undefined;
      const paintName = l.customColor !== null ? 'Custom' : factory ? 'Factory colour' : PAINTS[look.paintIndex].name;
      const pg = sec('Exterior tuning', paintName);
      const paints = grid(pg);
      if (e.color !== undefined) swatch(paints, 'paint-factory', e.color, factory, 'Factory colour', () => ((l.paint = null), (l.customColor = null)));
      PAINTS.forEach((p, i) => swatch(paints, `paint-${i}`, p.color, l.customColor === null && !factory && look.paintIndex === i, p.name, () => ((l.paint = i), (l.customColor = null))));
      const custom = document.createElement('label');
      custom.className = `swatch custom${l.customColor !== null ? ' on' : ''}`;
      custom.dataset.nav = '';
      custom.dataset.key = 'paint-custom';
      custom.title = 'Custom colour';
      const picker = document.createElement('input');
      picker.type = 'color';
      picker.id = 'garage-custom-colour';
      picker.value = hex(l.customColor ?? look.color);
      picker.setAttribute('aria-label', 'Custom colour');
      picker.addEventListener('input', () => {
        l.customColor = parseInt(picker.value.slice(1), 16);
        this.saveLook();
      });
      picker.addEventListener('change', () => {
        this.h.sound('accept');
        this.buildGarage();
      });
      custom.appendChild(picker);
      paints.appendChild(custom);
      slider(sec('Color saturation'), 'sat', l.sat ?? 1, 1.6, (v) => (l.sat = v));
      slider(sec('Reflections'), 'refl', l.refl ?? 1, 2, (v) => (l.refl = v));
      select(sec('Body material'), 'finish', FINISHES.map((f) => f.name), Math.max(0, FINISHES.findIndex((f) => f.id === look.finish)), (i) => (l.finish = FINISHES[i].id));
    } else if (S === 'livery') {
      const sg = sec('Style');
      select(sg, 'style', STYLES, l.style ?? 0, (i) => (l.style = i));
      if ((l.style ?? 0) > 0 || (l.print ?? 0) > 0) {
        const sc = grid(sg);
        STYLE_COLOURS.forEach((c, i) => swatch(sc, `stc-${i}`, c, (l.styleColor ?? STYLE_COLOURS[0]) === c, 'Style colour', () => (l.styleColor = c)));
      }
    } else if (S === 'prints') {
      const pr = sec('Print', PRINTS[l.print ?? 0]);
      const chips = document.createElement('div');
      chips.className = 'gx-chips';
      PRINTS.forEach((n, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `chip${(l.print ?? 0) === i ? ' on' : ''}`;
        b.dataset.nav = '';
        b.dataset.key = `print-${i}`;
        b.textContent = i === 0 ? 'No print' : `+ ${n}`;
        b.addEventListener('click', () => {
          l.print = i;
          redo();
        });
        chips.appendChild(b);
      });
      pr.appendChild(chips);
    } else if (S === 'wheels') {
      const rims = grid(sec('Rims', l.rim === null ? 'Factory' : ''));
      if (e.rim !== undefined && !RIM_COLOURS.includes(e.rim)) swatch(rims, 'rim-factory', e.rim, l.rim === null, 'Factory rims', () => (l.rim = null));
      RIM_COLOURS.forEach((c, i) => swatch(rims, `rim-${i}`, c, look.rim === c && !(l.rim === null && e.rim !== undefined && !RIM_COLOURS.includes(e.rim)), 'Rim colour', () => (l.rim = c)));
    } else if (S === 'calipers') {
      const cal = grid(sec('Brake calipers', l.caliper === null ? 'Factory' : ''));
      if (e.caliper !== undefined && !CALIPER_COLOURS.includes(e.caliper)) swatch(cal, 'cal-factory', e.caliper, l.caliper === null, 'Factory calipers', () => (l.caliper = null));
      CALIPER_COLOURS.forEach((c, i) => swatch(cal, `cal-${i}`, c, look.caliper === c && !(l.caliper === null && e.caliper !== undefined && !CALIPER_COLOURS.includes(e.caliper)), 'Caliper colour', () => (l.caliper = c)));
    } else if (S === 'lights') {
      const glow = grid(sec('Underglow', look.underglow ? '' : 'Off'));
      UNDERGLOW_COLOURS.forEach((c, i) => swatch(glow, `glow-${i}`, c === 0 ? null : c, look.underglow === c, c === 0 ? 'Underglow off' : 'Underglow colour', () => (l.underglow = c), c === 0 ? 'off' : ''));
      sec('Tip').insertAdjacentHTML('beforeend', '<div class="gx-text">Underglow shows best at night and in the rain, when it lights the wet road under the car.</div>');
    } else if (S === 'performance') {
      const p = perfOf(e.id, ups);
      metrics(sec('Main metrics', `${p.cls} ${p.pi}`));
      const st = statsOf(e.id);
      sec('Edition').insertAdjacentHTML(
        'beforeend',
        `<div class="gx-text"><b>${esc(e.name)}</b>: ${esc(e.tagline)}</div><div class="gx-kv"><span>Class</span><b>${p.cls} · ${p.pi}</b><span>Rarity</span><b>${rar.name}</b><span>Power</span><b>${Math.round(st.power * 100)}</b><span>Grip</span><b>${Math.round(st.grip * 100)}</b><span>Weight</span><b>${Math.round(st.weight * 100)}</b></div>`,
      );
      const chg = sec('Other editions');
      const chips = document.createElement('div');
      chips.className = 'gx-chips';
      EDITIONS.forEach((x) => {
        const locked = !owns(s, x.id);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `chip${x.id === e.id ? ' on' : ''}`;
        b.dataset.nav = '';
        b.dataset.key = `ed-${x.id}`;
        b.innerHTML = `${esc(modelOf(x.id).name)} ${esc(x.name)}${locked ? `<span class="soon">${lockText(s, x.id)}</span>` : ''}`;
        if (locked) b.setAttribute('aria-disabled', 'true');
        b.addEventListener('click', () => {
          if (locked) return;
          this.pickEdition(x.id);
          this.h.sound('accept');
          this.buildGarage();
        });
        chips.appendChild(b);
      });
      chg.appendChild(chips);
    } else if (S === 'driver') {
      const g = sec('Driver name');
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.maxLength = 14;
      inp.value = s.name;
      inp.className = 'gx-select';
      inp.dataset.nav = '';
      inp.dataset.key = 'driver-name';
      inp.style.cssText = '-webkit-user-select:text;user-select:text;cursor:text';
      inp.addEventListener('keydown', (ev) => {
        ev.stopPropagation();
        if (ev.key === 'Enter' || ev.key === 'Escape') inp.blur();
      });
      inp.addEventListener('change', () => {
        s.name = inp.value.replace(/[^\w .\-]/g, '').trim().slice(0, 14) || 'Driver';
        this.h.save();
        this.profileCache = '';
      });
      g.appendChild(inp);
      sec('').insertAdjacentHTML('beforeend', '<div class="gx-text">Your name shows on the leaderboards, over your car online and on the race results.</div>');
    } else if (S === 'stats') {
      const net = this.h.onlineInfo();
      sec('Records').insertAdjacentHTML(
        'beforeend',
        `<div class="gx-kv"><span>Speed points</span><b>${Math.floor(s.speedPoints).toLocaleString('en-US')}</b><span>Best lap</span><b>${formatLap(s.bestLap)}</b><span>Credits</span><b>${Math.floor(s.credits ?? 0).toLocaleString('en-US')} CR</b><span>Cars owned</span><b>${EDITIONS.filter((x) => owns(s, x.id)).length} / ${EDITIONS.length}</b><span>Venue</span><b>${esc(VENUES.find((v) => v.id === this.h.venueId())?.name ?? '')}</b><span>Online</span><b>${net.status === 'online' ? `${net.players} in the room` : 'Offline'}</b></div>`,
      );
    } else if (S === 'help') {
      sec('Garage help').insertAdjacentHTML(
        'beforeend',
        `<div class="gx-text"><b>Turn the car</b>: drag across it, or stop the turntable on the right.<br><b>Sliders and pickers</b>: ← → change them with the keyboard or the D-pad.<br><b>Style</b> paints stripes or a two-tone over your colour; pick its colour under the style.<br><b>Print</b> adds your race number, speed lines or a chequered band on the sides.<br><b>Random</b> rolls a whole new look; <b>Default</b> puts the edition's own back.</div>`,
      );
    }

    const nav = this.navs.garage!;
    const again = focusedKey ? (this.root('garage').querySelector(`[data-key="${focusedKey}"]`) as HTMLElement | null) : null;
    if (again) nav.reset(again);
    else if (this.current === 'garage') requestAnimationFrame(() => nav.reset(list.querySelector('.gx-item.on') as HTMLElement | null));
  }
  private root(id: PageId): HTMLElement {
    return $(id);
  }
}
