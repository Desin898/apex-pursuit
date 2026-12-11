// ─────────────────────────────────────────────────────────────────────────────
// Engine voices (Phase 11): every car sounds like its own engine. A voice is a waveform built
// from the engine's firing orders (an engine of n cylinders fires n/2 times a revolution; its
// sound is that order and its multiples, plus the half orders that make an uneven engine burble),
// a filter that opens with revs and throttle, an induction howl at high revs, and the extras:
// turbo spool and whistle with a blow-off valve, overrun crackle, and the whine of hybrid motors.
// 'x1' (the house car) keeps its own code path in AudioEngine.
// ─────────────────────────────────────────────────────────────────────────────

export interface EngineVoice {
  /** engine order of the waveform's fundamental (harmonic n is order fund × n) */
  fund: number;
  /** harmonic amplitudes, from n = 0 (unused) */
  amps: number[];
  /** second oscillator (a saw) and the sub (a sine), as engine orders */
  orderB: number;
  orderSub: number;
  gains: [number, number, number];
  /** idle burble depth */
  lump: number;
  /** low-pass: base Hz, + per rev range, + per throttle, + past the howl point */
  filter: [number, number, number, number];
  /** induction howl: strength, centre Hz at idle, + at redline, from this part of the rev range */
  howl: [number, number, number, number];
  /** 0..1.5 turbo (spool whine, whistle and blow-off) */
  turbo: number;
  /** 0..1 crackle and pops on the overrun and downshifts */
  crackle: number;
  /** 0..1 electric motor whine (hybrids) */
  electric: number;
  /** overall level */
  level: number;
}

/** Amplitudes for an engine: the firing order and its multiples strong, half orders for burble, a rasp elsewhere. */
function firing(fund: number, firingOrder: number, n: number, burble: number, rasp: number, tilt: number): number[] {
  const a = [0];
  for (let k = 1; k <= n; k++) {
    const order = fund * k;
    const f = order / firingOrder;
    let v = rasp;
    if (Math.abs(f - Math.round(f)) < 0.01) v = 1;
    else if (Math.abs(f * 2 - Math.round(f * 2)) < 0.01) v = burble;
    a.push(v / (1 + tilt * k));
  }
  return a;
}

export const VOICES: Record<string, EngineVoice> = {
  // Porsche 911 GT3 RS: high-revving naturally aspirated flat six (as tuned in 4.6)
  'flat6-na': {
    fund: 1.5, amps: [0, 0.32, 1.0, 0.42, 0.72, 0.22, 0.55, 0.14, 0.36, 0.09, 0.26, 0.06, 0.2, 0.05, 0.12, 0.04, 0.1],
    orderB: 3.012, orderSub: 1.5, gains: [0.62, 0.12, 0.22], lump: 0.12,
    filter: [420, 4600, 2600, 2400], howl: [1, 1500, 2600, 0.55], turbo: 0, crackle: 1, electric: 0, level: 1,
  },
  // naturally aspirated V12 (Aventador, Vulcan, Huayra R): smooth order 6 and 12, a shriek at the top
  'v12-na': {
    fund: 1.5, amps: firing(1.5, 6, 16, 0.3, 0.12, 0.05),
    orderB: 6.02, orderSub: 3, gains: [0.6, 0.16, 0.16], lump: 0.04,
    filter: [520, 5600, 2800, 3200], howl: [1.25, 1700, 3200, 0.5], turbo: 0, crackle: 0.8, electric: 0, level: 1.02,
  },
  // flat-plane twin-turbo V8 (McLaren 720S, Jesko): order 4, hard-edged, turbo hiss
  'v8-flat-tt': {
    fund: 1, amps: firing(1, 4, 16, 0.35, 0.15, 0.07),
    orderB: 4.01, orderSub: 2, gains: [0.58, 0.18, 0.2], lump: 0.07,
    filter: [380, 3700, 2400, 1300], howl: [0.55, 1300, 2300, 0.6], turbo: 1, crackle: 0.45, electric: 0, level: 1,
  },
  // the same with hybrid motors (McLaren W1, Aston Martin Valhalla)
  'v8-flat-tt-hybrid': {
    fund: 1, amps: firing(1, 4, 16, 0.35, 0.15, 0.07),
    orderB: 4.01, orderSub: 2, gains: [0.58, 0.18, 0.2], lump: 0.06,
    filter: [400, 3900, 2400, 1400], howl: [0.6, 1300, 2400, 0.6], turbo: 0.9, crackle: 0.35, electric: 0.8, level: 1,
  },
  // cross-plane twin-turbo V8 (Aston Martin DB12): the V8 burble at orders 1 and 2
  'v8-cross-tt': {
    fund: 0.5, amps: firing(0.5, 4, 26, 0.55, 0.2, 0.06),
    orderB: 4.01, orderSub: 1, gains: [0.6, 0.14, 0.3], lump: 0.3,
    filter: [300, 2900, 2200, 800], howl: [0.25, 900, 1800, 0.65], turbo: 0.9, crackle: 0.7, electric: 0, level: 1.04,
  },
  // naturally aspirated cross-plane V8 (police Charger, SWAT van)
  'v8-hemi': {
    fund: 0.5, amps: firing(0.5, 4, 26, 0.65, 0.22, 0.07),
    orderB: 4.01, orderSub: 1, gains: [0.6, 0.12, 0.34], lump: 0.36,
    filter: [280, 2600, 2100, 600], howl: [0.2, 800, 1600, 0.65], turbo: 0, crackle: 0.5, electric: 0, level: 1.05,
  },
  // the Viper's odd-firing V10
  'v10-na': {
    fund: 0.5, amps: firing(0.5, 5, 26, 0.5, 0.25, 0.06),
    orderB: 5.02, orderSub: 2.5, gains: [0.6, 0.15, 0.26], lump: 0.2,
    filter: [350, 3800, 2400, 1300], howl: [0.5, 1100, 2300, 0.6], turbo: 0, crackle: 0.6, electric: 0, level: 1,
  },
  // twin-turbo straight six (BMW M4): order 3, raspy, pops
  'i6-tt': {
    fund: 0.5, amps: firing(0.5, 3, 24, 0.3, 0.28, 0.06),
    orderB: 3.01, orderSub: 1.5, gains: [0.6, 0.18, 0.22], lump: 0.12,
    filter: [330, 3300, 2600, 900], howl: [0.3, 1000, 2000, 0.6], turbo: 1, crackle: 1, electric: 0, level: 1,
  },
  // quad-turbo W16 (Veyron): deep, smooth, a huge rush of air
  'w16-qt': {
    fund: 1, amps: firing(1, 8, 16, 0.45, 0.18, 0.08),
    orderB: 8.02, orderSub: 2, gains: [0.55, 0.12, 0.36], lump: 0.05,
    filter: [260, 2300, 1900, 600], howl: [0.25, 800, 1500, 0.65], turbo: 1.4, crackle: 0.1, electric: 0, level: 1.04,
  },
  // naturally aspirated V16 with hybrid motors (Tourbillon): a high, smooth wail
  'v16-na-hybrid': {
    fund: 2, amps: firing(2, 8, 12, 0.3, 0.1, 0.04),
    orderB: 8.02, orderSub: 4, gains: [0.6, 0.16, 0.14], lump: 0.03,
    filter: [560, 6200, 3000, 3400], howl: [1.4, 1800, 3400, 0.5], turbo: 0, crackle: 0.3, electric: 0.7, level: 1,
  },
  // the Gemera's 2-litre twin-turbo three ("Tiny Friendly Giant") with three electric motors
  'i3-tt-hybrid': {
    fund: 0.5, amps: firing(0.5, 1.5, 24, 0.45, 0.3, 0.05),
    orderB: 1.51, orderSub: 0.75, gains: [0.6, 0.2, 0.3], lump: 0.35,
    filter: [280, 2700, 2300, 700], howl: [0.25, 900, 1800, 0.6], turbo: 1.2, crackle: 0.6, electric: 0.9, level: 1.05,
  },
};

/** The voice for a car's sound name ('x1' and unknown names: null, the house car). */
export function voiceOf(name: string): EngineVoice | null {
  return VOICES[name] ?? null;
}
