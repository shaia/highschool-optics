/**
 * Lesson 7.1 (a periodic wave): the source's motion makes the shape of the wave.
 *
 * A source at x = 0 repeats one motion every period T, starting at t = 0 from rest position. The rope carries
 * that motion away at v: the particle at x does exactly what the source did a time x/v earlier,
 *
 *     y(x, t) = s(t − x/v)   for 0 ≤ t − x/v (behind the front), and 0 ahead of the front x = v·t,
 *
 * where s(τ) is the source's displacement. So a periodic wave is a pulse (one period of the source) repeated
 * every T; it repeats along the rope every λ = v·T and in time every T. The front of the wave is where the
 * source's first motion has just arrived: the particle there moves the way the source first moved.
 *
 * Three source motions, all starting at 0:
 *  - `sine`: s = first·A·sin(2πτ/T), a sinusoidal wave (the same wave as `harmonic(A, vT, T)` of ./harmonic);
 *  - `zigzag`: straight segments 0 → first·A at T/4 → −first·A at 3T/4 → 0 at T (exact grid corners);
 *  - `hump`: a triangle hump 0 → first·A → 0 that takes `hump` seconds, then a pause at rest until T.
 *    A longer pause gives the same hump further apart: a different shape, and a longer wavelength.
 *
 * Optionally the source stops after `cycles` periods (one pulse, two pulses, …).
 */

export type SourceKind = 'sine' | 'zigzag' | 'hump';

export interface SourceMotion {
  kind: SourceKind;
  /** amplitude: the largest displacement of the source */
  A: number;
  /** period [s] */
  T: number;
  /** the source's first motion: +1 up, −1 down */
  first: 1 | -1;
  /** for `hump`: how long the hump takes [s] (≤ T); the rest of the period is a pause */
  hump: number;
}

export function sourceMotion(kind: SourceKind, A: number, T: number, first: 1 | -1 = 1, hump = T / 2): SourceMotion {
  return { kind, A, T, first, hump: Math.min(hump, T) };
}

/** A hump of duration h followed by a pause p: T = h + p. */
export const humpWithPause = (A: number, h: number, pause: number, first: 1 | -1 = 1) => sourceMotion('hump', A, h + pause, first, h);

/** The pause of a `hump` source (0 for the other kinds). */
export const pauseOf = (m: SourceMotion) => (m.kind === 'hump' ? m.T - m.hump : 0);

/** τ reduced to one period [0, T). */
const phaseTime = (tau: number, T: number) => {
  const r = tau - Math.floor(tau / T) * T;
  return r >= T - 1e-12 ? 0 : r;
};

/**
 * Corners of one period of the source's motion, (τ, y) from τ = 0 to τ = T, for the straight-segment kinds
 * (`zigzag`, `hump`); null for `sine`.
 */
export function sourceCorners(m: SourceMotion): [number, number][] | null {
  const { A, T, first } = m;
  if (m.kind === 'zigzag')
    return [
      [0, 0],
      [T / 4, first * A],
      [(3 * T) / 4, -first * A],
      [T, 0],
    ];
  if (m.kind === 'hump') {
    const out: [number, number][] = [
      [0, 0],
      [m.hump / 2, first * A],
      [m.hump, 0],
    ];
    if (T - m.hump > 1e-12) out.push([T, 0]);
    return out;
  }
  return null;
}

/** The source's displacement at time τ after it started (0 before it starts), repeating every T. */
export function sourceAt(m: SourceMotion, tau: number, cycles = Infinity): number {
  if (tau < 0 || tau >= cycles * m.T - 1e-12) return 0;
  const r = phaseTime(tau, m.T);
  if (m.kind === 'sine') return clean(m.first * m.A * Math.sin((2 * Math.PI * r) / m.T));
  const c = sourceCorners(m)!;
  for (let i = 1; i < c.length; i++) {
    const [t0, y0] = c[i - 1];
    const [t1, y1] = c[i];
    if (r <= t1 + 1e-12) return clean(t1 === t0 ? y1 : y0 + ((y1 - y0) * (r - t0)) / (t1 - t0));
  }
  return 0;
}

/** The wavelength the source makes on a rope where waves move at v: λ = v·T. */
export const wavelengthOf = (m: SourceMotion, v: number) => v * m.T;

/** Where the front of the wave is at time t (the source started at t = 0): x = v·t. */
export const frontAt = (v: number, t: number) => Math.max(0, v * t);

/** When the front reaches the particle at x: t = x/v. */
export const arrivalAt = (v: number, x: number) => x / v;

/** How many oscillations the source has made by time t, and so how many wavelengths lie between it and the front: t/T. */
export const wavesOut = (m: SourceMotion, t: number) => Math.max(0, t) / m.T;

/**
 * Displacement of the rope at x and time t when the source at x = 0 started at t = 0 (and stops after
 * `cycles` periods): the particle repeats the source's motion x/v later.
 */
export const ropeAt = (m: SourceMotion, v: number, x: number, t: number, cycles = Infinity) => sourceAt(m, t - x / v, cycles);

/** The same wave once it has been running for ever (no front): the steady periodic wave. */
export const steadyAt = (m: SourceMotion, v: number, x: number, t: number) => sourceAt(m, phaseTime(t - x / v, m.T));

/**
 * Velocity of the particle at x (up = +), as a slope of the source's motion: the particle moves the way the
 * source moved x/v earlier. 0 ahead of the front (and at a corner, the average of the two sides).
 */
export function velocityAt(m: SourceMotion, v: number, x: number, t: number, cycles = Infinity, steady = false): number {
  const h = 1e-6 * m.T;
  const f = steady ? (tt: number) => steadyAt(m, v, x, tt) : (tt: number) => ropeAt(m, v, x, tt, cycles);
  return clean((f(t + h) - f(t - h)) / (2 * h));
}

/** Which way the particle at x is moving: 'up', 'down', or 'rest' (at a crest, a trough, a pause or ahead of the front). */
export function motionOf(m: SourceMotion, v: number, x: number, t: number, cycles = Infinity, steady = false): 'up' | 'down' | 'rest' {
  const u = velocityAt(m, v, x, t, cycles, steady);
  const scale = (m.A / m.T) * 1e-6;
  return u > scale ? 'up' : u < -scale ? 'down' : 'rest';
}

/**
 * The rope on [x0, x1] at time t as vertices (x, y): sampled for a sine (at least 32 per wavelength), with
 * the exact corners for the straight-segment kinds, and the front as a corner.
 */
export function ropeSnapshot(m: SourceMotion, v: number, t: number, x0: number, x1: number, opts: { cycles?: number; steady?: boolean } = {}): [number, number][] {
  const cycles = opts.cycles ?? Infinity;
  const y = (x: number) => (opts.steady ? steadyAt(m, v, x, t) : ropeAt(m, v, x, t, cycles));
  const lambda = wavelengthOf(m, v);
  const xs = new Set<number>([x0, x1]);
  const n = Math.max(64, Math.ceil(((x1 - x0) / lambda) * 48));
  for (let i = 0; i <= n; i++) xs.add(clean(x0 + ((x1 - x0) * i) / n));
  // corners: where τ = t − x/v hits a corner time of some period, x = v(t − τc − kT)
  const corners = m.kind === 'sine' ? [] : sourceCorners(m)!.map(([tc]) => tc);
  const kHi = Math.ceil((v * t - x0) / lambda) + 1;
  const kLo = Math.floor((v * t - x1) / lambda) - 1;
  for (const tc of corners)
    for (let k = kLo; k <= kHi; k++) {
      const x = clean(v * (t - tc - k * m.T));
      if (x > x0 && x < x1) xs.add(x);
    }
  // the front and where the last pulse ends (if the source stopped)
  if (!opts.steady) {
    for (const x of [v * t, v * (t - cycles * m.T)]) if (Number.isFinite(x) && x > x0 && x < x1) xs.add(clean(x));
  }
  return [...xs].sort((a, b) => a - b).map((x) => [x, y(x)]);
}

/** The displacement–time graph of the particle at x on [t0, t1], as vertices (t, y). */
export function historyAtPoint(m: SourceMotion, v: number, x: number, t0: number, t1: number, opts: { cycles?: number; steady?: boolean } = {}): [number, number][] {
  const cycles = opts.cycles ?? Infinity;
  const y = (t: number) => (opts.steady ? steadyAt(m, v, x, t) : ropeAt(m, v, x, t, cycles));
  const ts = new Set<number>([t0, t1]);
  const n = Math.max(64, Math.ceil(((t1 - t0) / m.T) * 48));
  for (let i = 0; i <= n; i++) ts.add(clean(t0 + ((t1 - t0) * i) / n));
  const corners = m.kind === 'sine' ? [] : sourceCorners(m)!.map(([tc]) => tc);
  const lag = x / v;
  for (const tc of corners)
    for (let k = Math.floor((t0 - lag) / m.T) - 1; k <= Math.ceil((t1 - lag) / m.T) + 1; k++) {
      const t = clean(lag + tc + k * m.T);
      if (t > t0 && t < t1) ts.add(t);
    }
  if (!opts.steady) for (const t of [lag, lag + cycles * m.T]) if (Number.isFinite(t) && t > t0 && t < t1) ts.add(clean(t));
  return [...ts].sort((a, b) => a - b).map((t) => [t, y(t)]);
}

/**
 * The particles on [x0, x1] in the same phase as the particle at xP (a whole number of wavelengths away),
 * and those in opposite phase (an odd number of half wavelengths away). "Opposite" means a mirror motion
 * only for shapes symmetric under y → −y half a period later (sine, zigzag); a hump has no opposite phase.
 */
export function phaseMates(lambda: number, xP: number, x0: number, x1: number): { same: number[]; opposite: number[] } {
  const same: number[] = [];
  const opposite: number[] = [];
  for (let k = Math.ceil((x0 - xP) / lambda - 1e-9); xP + k * lambda <= x1 + 1e-9; k++) if (k !== 0) same.push(clean(xP + k * lambda));
  for (let k = Math.ceil((x0 - xP) / lambda - 0.5 - 1e-9); xP + (k + 0.5) * lambda <= x1 + 1e-9; k++) {
    const x = clean(xP + (k + 0.5) * lambda);
    if (x >= x0 - 1e-9) opposite.push(x);
  }
  return { same, opposite };
}

/** The shape is "half-period antisymmetric": half a period later the source is at minus where it was. */
export const hasOppositePhase = (m: SourceMotion) => m.kind !== 'hump';

/** The times on [t0, t1] at which the particle at x starts a new cycle of the steady wave (τ ≡ 0): x/v + kT. */
export function cycleStarts(m: SourceMotion, v: number, x: number, t0: number, t1: number): number[] {
  const out: number[] = [];
  const lag = x / v;
  for (let k = Math.ceil((t0 - lag) / m.T - 1e-9); lag + k * m.T <= t1 + 1e-9; k++) out.push(clean(lag + k * m.T));
  return out;
}

// ---------------------------------------------------------------------------------------------------
// Beyond the Bagrut: a source that moves along the medium (the shape it leaves depends on its motion too)

/**
 * A source moving at u (u < v) along the line of the wave emits a crest every T. A crest moves vT in that
 * time while the source moves uT after it, so ahead of the source crests are (v − u)T apart and behind it
 * (v + u)T apart.
 */
export const movingSourceWavelengths = (v: number, u: number, T: number) => ({ ahead: (v - u) * T, behind: (v + u) * T });

/** The source speed for a measured ratio r = λ(behind)/λ(ahead): u = v·(r − 1)/(r + 1). */
export const sourceSpeedFromRatio = (r: number, v: number) => (v * (r - 1)) / (r + 1);

/** Round off floating noise so grid answers come out exact. */
function clean(x: number): number {
  const r = Math.round(x * 1e9) / 1e9;
  return Math.abs(r - x) < 1e-9 ? (r === 0 ? 0 : r) : x;
}
