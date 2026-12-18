/**
 * Chapter 7 (periodic waves in a one-dimensional medium): one shared model for every lesson.
 *
 * A harmonic wave on a long rope: y(x, t) = A·sin(2π(t/T − dir·x/λ) + φ0). The wave moves in +x for dir = 1
 * and in −x for dir = −1, at v = λ/T = fλ. Every particle of the rope oscillates with the source's period T;
 * two particles a distance Δx apart differ in phase by 2π·Δx/λ, so particles a whole number of wavelengths
 * apart move together ("in phase") and particles an odd number of half wavelengths apart move opposite.
 *
 * The Bagrut draws these waves on a squared grid, so the helpers return exact positions of crests, troughs
 * and rest points, and snapshots shifted by v·Δt, not only sampled curves.
 *
 * On top of one wave: two waves on the same rope (superposition; the resultant of two equal-frequency waves
 * moving the same way, and two equal waves moving opposite ways = a standing wave), the allowed waves on a
 * string tied at both ends (λn = 2L/n, fn = n·v/2L), and Melde's experiment (a vibrator at frequency f,
 * tension from a hanging mass, n loops between the vibrator and the pulley).
 */
import { stringSpeed } from './wave-basics';

const TAU = 2 * Math.PI;

// ---------------------------------------------------------------------------------------------------
// One harmonic wave

export interface Harmonic {
  /** amplitude */
  A: number;
  /** wavelength */
  lambda: number;
  /** period */
  T: number;
  /** +1: moves in +x; −1: moves in −x */
  dir: 1 | -1;
  /** phase at x = 0, t = 0 [rad]; 0 means the particle at x = 0 is at rest position, moving up */
  phi0: number;
}

export const harmonic = (A: number, lambda: number, T: number, dir: 1 | -1 = 1, phi0 = 0): Harmonic => ({ A, lambda, T, dir, phi0 });

/** v = λ/T */
export const speedOf = (w: Harmonic) => w.lambda / w.T;
/** f = 1/T */
export const frequencyOf = (w: Harmonic) => 1 / w.T;

/** The phase of the particle at x at time t [rad]. */
export const phaseAt = (w: Harmonic, x: number, t: number) => TAU * (t / w.T - (w.dir * x) / w.lambda) + w.phi0;

/** Displacement y(x, t). */
export const displacementAt = (w: Harmonic, x: number, t: number) => w.A * Math.sin(phaseAt(w, x, t));

/** Velocity of the particle at x (up = +). */
export const particleVelocityAt = (w: Harmonic, x: number, t: number) => ((TAU * w.A) / w.T) * Math.cos(phaseAt(w, x, t));

/** The largest speed of a particle: 2πA/T (beyond the 5-unit syllabus, for comparison only). */
export const maxParticleSpeed = (w: Harmonic) => (TAU * w.A) / w.T;

/** Distance a particle travels in one period: 4A (it does not move along the rope). */
export const pathPerPeriod = (w: Harmonic) => 4 * w.A;

/** Sampled snapshot y(x) at time t on [x0, x1]. */
export function snapshotAt(w: Harmonic, t: number, x0: number, x1: number, n = 240): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    out.push([x, displacementAt(w, x, t)]);
  }
  return out;
}

/** Sampled displacement–time graph of the particle at x on [t0, t1]. */
export function historyOf(w: Harmonic, x: number, t0: number, t1: number, n = 240): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = t0 + ((t1 - t0) * i) / n;
    out.push([t, displacementAt(w, x, t)]);
  }
  return out;
}

/** How far the whole picture shifts in Δt: dir·v·Δt (a snapshot at t + Δt is the one at t moved by this). */
export const shiftIn = (w: Harmonic, dt: number) => w.dir * speedOf(w) * dt;

export type Feature = 'crest' | 'trough' | 'rest-up' | 'rest-down';

/**
 * Exact positions on [x0, x1] at time t of crests, troughs and rest points (displacement zero), with which
 * way a particle at a rest point is moving. Sorted by x.
 */
export function featuresAt(w: Harmonic, t: number, x0: number, x1: number): { x: number; kind: Feature }[] {
  // phase(x) = c − dir·2πx/λ; features where phase ≡ π/2 (crest), 3π/2 (trough), 0 (rest, moving up), π (rest, moving down)
  const c = TAU * (t / w.T) + w.phi0;
  const kinds: [number, Feature][] = [
    [Math.PI / 2, 'crest'],
    [(3 * Math.PI) / 2, 'trough'],
    [0, 'rest-up'],
    [Math.PI, 'rest-down'],
  ];
  const out: { x: number; kind: Feature }[] = [];
  for (const [p, kind] of kinds) {
    // dir·2πx/λ = c − p − 2πm  →  x = dir·λ·(c − p − 2πm)/2π
    const base = (w.dir * w.lambda * (c - p)) / TAU;
    const mLo = Math.floor((base - x1) / w.lambda) - 1;
    const mHi = Math.ceil((base - x0) / w.lambda) + 1;
    for (let m = mLo; m <= mHi; m++) {
      const x = base - m * w.lambda;
      if (x >= x0 - 1e-9 && x <= x1 + 1e-9) out.push({ x: clean(x), kind });
    }
  }
  return out.sort((a, b) => a.x - b.x);
}

/** The particle at x: is it moving up, down, or momentarily at rest (at a crest or a trough)? */
export function motionAt(w: Harmonic, x: number, t: number, eps = 1e-9): 'up' | 'down' | 'rest' {
  const v = particleVelocityAt(w, x, t);
  return v > eps * maxParticleSpeed(w) ? 'up' : v < -eps * maxParticleSpeed(w) ? 'down' : 'rest';
}

// ---------------------------------------------------------------------------------------------------
// Phase between two points

/** Phase difference between two particles Δx apart [rad], 2π·Δx/λ (not reduced). */
export const phaseDiff = (dx: number, lambda: number) => (TAU * dx) / lambda;

/** The same in cycles (fractions of a period): Δx/λ. */
export const cyclesApart = (dx: number, lambda: number) => dx / lambda;

/** Phase difference reduced to [0, 2π). */
export const reducedPhase = (phi: number) => clean(((phi % TAU) + TAU) % TAU);

/** Particles Δx apart move together (a whole number of wavelengths apart). */
export const inPhase = (dx: number, lambda: number, eps = 1e-9) => Math.abs(dx / lambda - Math.round(dx / lambda)) < eps;

/** Particles Δx apart move opposite (an odd number of half wavelengths apart). */
export const antiPhase = (dx: number, lambda: number, eps = 1e-9) => inPhase(dx - lambda / 2, lambda, eps);

/** How long after particle P does particle Q (Δx further along the direction of travel) do the same thing: Δx/v. */
export const lagTime = (dx: number, v: number) => dx / v;

// ---------------------------------------------------------------------------------------------------
// Changing the medium: the source keeps f, the medium sets v, λ follows

/** λ2 = λ1·v2/v1 (f unchanged). */
export const wavelengthInNewMedium = (lambda1: number, v1: number, v2: number) => (lambda1 * v2) / v1;

// ---------------------------------------------------------------------------------------------------
// Superposition of harmonic waves on one rope

/** y(x, t) of several waves together. */
export const sumAt = (waves: readonly Harmonic[], x: number, t: number) => waves.reduce((s, w) => s + displacementAt(w, x, t), 0);

/** Sampled snapshot of the sum. */
export function sumSnapshot(waves: readonly Harmonic[], t: number, x0: number, x1: number, n = 240): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    out.push([x, sumAt(waves, x, t)]);
  }
  return out;
}

/** Amplitude of the sum of two equal-frequency oscillations with phase difference Δφ: √(A1² + A2² + 2A1A2·cos Δφ). */
export const resultantAmplitude = (A1: number, A2: number, dphi: number) =>
  clean(Math.sqrt(Math.max(0, A1 * A1 + A2 * A2 + 2 * A1 * A2 * Math.cos(dphi))));

/** Constructive (in phase), destructive (opposite) or in between, for a phase difference Δφ. */
export function interferenceKind(dphi: number, eps = 1e-9): 'constructive' | 'destructive' | 'partial' {
  const r = reducedPhase(dphi);
  if (r < eps || TAU - r < eps) return 'constructive';
  if (Math.abs(r - Math.PI) < eps) return 'destructive';
  return 'partial';
}

// ---------------------------------------------------------------------------------------------------
// Standing waves

/**
 * Two equal waves (amplitude A, wavelength λ, period T) moving opposite ways, with a node at x = xNode:
 * y = 2A·sin(2π(x − xNode)/λ)·cos(2πt/T).
 */
export const standingAt = (A: number, lambda: number, T: number, x: number, t: number, xNode = 0) =>
  2 * A * Math.sin((TAU * (x - xNode)) / lambda) * Math.cos((TAU * t) / T);

/** The two travelling waves whose sum is standingAt(A, λ, T, x, t, xNode). */
export function standingParts(A: number, lambda: number, T: number, xNode = 0): [Harmonic, Harmonic] {
  // sin(k(x−a))cos(ωt) = ½[sin(ωt + k(x−a)) − sin(ωt − k(x−a))]
  const k = TAU / lambda;
  return [harmonic(A, lambda, T, -1, -k * xNode), harmonic(A, lambda, T, 1, Math.PI + k * xNode)];
}

/** Amplitude of the particle at x in the standing wave: |2A·sin(2π(x − xNode)/λ)|. */
export const standingAmplitudeAt = (A: number, lambda: number, x: number, xNode = 0) => Math.abs(clean(2 * A * Math.sin((TAU * (x - xNode)) / lambda)));

/** Node positions on [x0, x1]: xNode + m·λ/2. */
export const nodesIn = (lambda: number, x0: number, x1: number, xNode = 0) => gridIn(xNode, lambda / 2, x0, x1);

/** Antinode positions on [x0, x1]: xNode + λ/4 + m·λ/2. */
export const antinodesIn = (lambda: number, x0: number, x1: number, xNode = 0) => gridIn(xNode + lambda / 4, lambda / 2, x0, x1);

/** Distance between neighbouring nodes (or antinodes): λ/2; node to the next antinode: λ/4. */
export const nodeSpacing = (lambda: number) => lambda / 2;

// ---------------------------------------------------------------------------------------------------
// A string tied at both ends (length L)

/** λn = 2L/n */
export const harmonicWavelength = (L: number, n: number) => (2 * L) / n;
/** fn = n·v/(2L) */
export const harmonicFrequency = (L: number, n: number, v: number) => (n * v) / (2 * L);
/** f1 = v/(2L) */
export const fundamental = (L: number, v: number) => v / (2 * L);
/** Is f an allowed frequency? Returns n, or null. */
export function modeOf(f: number, L: number, v: number, eps = 1e-6): number | null {
  const n = f / fundamental(L, v);
  return Math.abs(n - Math.round(n)) < eps && Math.round(n) >= 1 ? Math.round(n) : null;
}
/** The allowed frequencies up to fMax. */
export function allowedFrequencies(L: number, v: number, fMax: number): number[] {
  const out: number[] = [];
  for (let n = 1; harmonicFrequency(L, n, v) <= fMax + 1e-9; n++) out.push(harmonicFrequency(L, n, v));
  return out;
}

/** Beyond the Bagrut: one end tied and one free, fn = (2n − 1)·v/(4L). */
export const openEndFrequency = (L: number, n: number, v: number) => ((2 * n - 1) * v) / (4 * L);

// ---------------------------------------------------------------------------------------------------
// Melde's experiment: a vibrator of frequency f at one end, a pulley at distance L, a hanging mass m

export const G = 9.8;

/** Tension from the hanging mass: m·g. */
export const tensionFromMass = (m: number, g = G) => m * g;

/** v from the count of loops: n loops in L → λ = 2L/n → v = fλ = 2Lf/n. */
export const meldeSpeed = (f: number, L: number, n: number) => (2 * L * f) / n;

/** v on the string from the tension and mass per length: √(F/μ). */
export const meldeStringSpeed = (m: number, mu: number, g = G) => stringSpeed(tensionFromMass(m, g), mu);

/** How many loops form (exactly, may be non-integer: then no steady pattern). */
export const meldeLoops = (f: number, L: number, m: number, mu: number, g = G) => (2 * L * f) / meldeStringSpeed(m, mu, g);

/** The hanging mass that gives exactly n loops: m = μ·(2Lf/n)²/g. */
export const massForLoops = (f: number, L: number, n: number, mu: number, g = G) => (mu * meldeSpeed(f, L, n) ** 2) / g;

/** μ from one measurement: μ = m·g/v². */
export const muFromMelde = (f: number, L: number, n: number, m: number, g = G) => tensionFromMass(m, g) / meldeSpeed(f, L, n) ** 2;

// ---------------------------------------------------------------------------------------------------

function gridIn(start: number, step: number, x0: number, x1: number): number[] {
  const out: number[] = [];
  const mLo = Math.ceil((x0 - start) / step - 1e-9);
  const mHi = Math.floor((x1 - start) / step + 1e-9);
  for (let m = mLo; m <= mHi; m++) out.push(clean(start + m * step));
  return out;
}

/** Snap floating noise off values that should be exact on the grid (a multiple of 1e-6 to within 1e-9); leave others. */
function clean(x: number): number {
  const r = Math.round(x * 1e6) / 1e6;
  return Math.abs(r - x) < 1e-9 ? (r === 0 ? 0 : r) : x;
}
