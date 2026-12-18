/**
 * Lesson 7.5 (standing waves and boundary conditions): what physics/harmonic does not already give.
 *
 *  - The particle velocity in a standing wave, and the "loop" a particle is in (all particles of one loop move
 *    together; neighbouring loops move opposite).
 *  - How a standing wave forms on a real rope: one source starts a wave at x = xs at t = 0, the wave runs into a
 *    fixed end (a wall at xWall) and comes back inverted. As in lesson 6.5, the reflected wave is the incident one
 *    mirrored about the wall and inverted (an "image" wave coming from behind the wall), so the rope left of the
 *    wall is y(x) = y_inc(x) − y_inc(2·xWall − x): zero at the wall at every moment.
 *  - The boundary-condition test on a string of length L: take the standing wave of wavelength λ that has a node
 *    at the left end (x = 0). A tied right end needs a node at x = L too, so the test is |sin(2πL/λ)| = 0, which
 *    holds only for L = n·λ/2. Beyond the Bagrut: a free right end (a ring on a smooth pole) needs an antinode
 *    there, |cos(2πL/λ)| = 0, which holds for L = (2n − 1)·λ/4.
 *
 * World units are whatever the caller uses (the lesson uses cm and s on its grid figures, m and Hz in examples).
 */
import { displacementAt, harmonic, speedOf, type Harmonic } from './harmonic';

const TAU = 2 * Math.PI;

/** Round off floating noise so grid answers come out exact. */
function clean(x: number): number {
  const r = Math.round(x * 1e9) / 1e9;
  return Math.abs(r - x) < 1e-9 ? (r === 0 ? 0 : r) : x;
}

// ---------------------------------------------------------------------------------------------------
// The standing wave y = 2A·sin(2π(x − xNode)/λ)·cos(2πt/T) (physics/harmonic standingAt)

/** Velocity of the particle at x in the standing wave (up = +): −2A·(2π/T)·sin(2π(x − xNode)/λ)·sin(2πt/T). */
export const standingVelocityAt = (A: number, lambda: number, T: number, x: number, t: number, xNode = 0) =>
  -2 * A * (TAU / T) * Math.sin((TAU * (x - xNode)) / lambda) * Math.sin((TAU * t) / T);

/**
 * Which loop the particle at x is in: loop m spans [xNode + m·λ/2, xNode + (m + 1)·λ/2]. A particle exactly at a
 * node belongs to no loop (null).
 */
export function loopOf(lambda: number, x: number, xNode = 0): number | null {
  const u = (x - xNode) / (lambda / 2);
  if (Math.abs(u - Math.round(u)) < 1e-9) return null;
  return Math.floor(u);
}

/**
 * How two particles of a standing wave move relative to each other: 'same' (in the same loop or loops an even
 * number apart: they move together, up at the same moments), 'opposite' (an odd number of loops apart), or
 * 'node' when either is at a node (it does not move at all).
 */
export function standingRelation(lambda: number, x1: number, x2: number, xNode = 0): 'same' | 'opposite' | 'node' {
  const a = loopOf(lambda, x1, xNode);
  const b = loopOf(lambda, x2, xNode);
  if (a === null || b === null) return 'node';
  return Math.abs(a - b) % 2 === 0 ? 'same' : 'opposite';
}

/** The moments in [t0, t1] at which the whole rope is flat: cos(2πt/T) = 0, t = T/4 + m·T/2. */
export function flatMoments(T: number, t0: number, t1: number): number[] {
  const out: number[] = [];
  for (let m = Math.ceil((t0 - T / 4) / (T / 2) - 1e-9); T / 4 + (m * T) / 2 <= t1 + 1e-9; m++) out.push(clean(T / 4 + (m * T) / 2));
  return out;
}

/** The moments in [t0, t1] at which every particle is momentarily at rest at its largest displacement: t = m·T/2. */
export function extremeMoments(T: number, t0: number, t1: number): number[] {
  const out: number[] = [];
  for (let m = Math.ceil(t0 / (T / 2) - 1e-9); (m * T) / 2 <= t1 + 1e-9; m++) out.push(clean((m * T) / 2));
  return out;
}

/**
 * Net power carried past x (positive: to the right), averaged over a period, by two waves of amplitudes A1
 * (moving right) and A2 (moving left) on the same rope. Each wave carries power ∝ amplitude², so the net is
 * ∝ A1² − A2²: zero for a standing wave made of equal waves. Returned in units of the power of a wave of
 * amplitude 1 (the constant μ·v·ω²/2 is left out).
 */
export const netPowerRight = (A1: number, A2: number) => clean(A1 * A1 - A2 * A2);

// ---------------------------------------------------------------------------------------------------
// Forming a standing wave: a source switched on at t = 0, a fixed end at xWall

/**
 * Displacement at x of the wave `w` (moving in +x) whose source at xs was switched on at t = 0: the front is at
 * xs + v·t, and the rope beyond it is still at rest. `w` should have its phase chosen so the source starts at
 * rest position (use startedWave).
 */
export function startedAt(w: Harmonic, xs: number, x: number, t: number): number {
  if (x < xs - 1e-12) return 0;
  const front = xs + speedOf(w) * t;
  return x <= front + 1e-12 ? displacementAt(w, x, t) : 0;
}

/** A wave moving in +x whose source at xs starts at rest position at t = 0, moving up (A, λ, T as in harmonic). */
export const startedWave = (A: number, lambda: number, T: number, xs: number): Harmonic => harmonic(A, lambda, T, 1, (TAU * xs) / lambda);

/**
 * The rope between the source (xs) and a fixed end (xWall > xs): the incident wave plus its reflection, which is
 * the incident wave mirrored about the wall and inverted (lesson 6.5). Valid until the reflected front gets back
 * to the source, t ≤ 2(xWall − xs)/v.
 */
export const wallRopeAt = (w: Harmonic, xs: number, xWall: number, x: number, t: number) =>
  clean(startedAt(w, xs, x, t) - startedAt(w, xs, 2 * xWall - x, t));

/** The incident part alone (zero beyond the wall). */
export const incidentPartAt = (w: Harmonic, xs: number, xWall: number, x: number, t: number) => (x > xWall ? 0 : startedAt(w, xs, x, t));

/** The reflected part alone (moving in −x from the wall). */
export const reflectedPartAt = (w: Harmonic, xs: number, xWall: number, x: number, t: number) =>
  x > xWall ? 0 : clean(-startedAt(w, xs, 2 * xWall - x, t));

/** Where the reflected front is at time t (null before the incident front reaches the wall). */
export function reflectedFront(w: Harmonic, xs: number, xWall: number, t: number): number | null {
  const reach = (xWall - xs) / speedOf(w);
  return t < reach ? null : clean(xWall - speedOf(w) * (t - reach));
}

// ---------------------------------------------------------------------------------------------------
// The boundary-condition test on a string of length L

export type FarEnd = 'fixed' | 'free';

/**
 * Take the standing wave of wavelength λ with a node at x = 0. How far does it miss the condition at x = L, as a
 * fraction of the antinode amplitude? Fixed end: |sin(2πL/λ)| (0 = there is a node there, as required).
 * Free end (beyond the Bagrut): |cos(2πL/λ)| (0 = there is an antinode there, as required).
 */
export function endMismatch(L: number, lambda: number, end: FarEnd = 'fixed'): number {
  const a = (TAU * L) / lambda;
  return Math.abs(clean(end === 'fixed' ? Math.sin(a) : Math.cos(a)));
}

/** How many half wavelengths fit on the string: 2L/λ (a whole number for an allowed wave on a tied string). */
export const halfWavelengthsIn = (L: number, lambda: number) => clean((2 * L) / lambda);

/** Is a wave of frequency f a standing-wave mode of a string of length L (wave speed v)? Its n, or null. */
export function modeFor(f: number, L: number, v: number, end: FarEnd = 'fixed', eps = 1e-6): number | null {
  if (end === 'fixed') {
    const n = (2 * L * f) / v;
    return Math.abs(n - Math.round(n)) < eps && Math.round(n) >= 1 ? Math.round(n) : null;
  }
  // free far end: f = (2n − 1)·v/(4L)
  const k = (4 * L * f) / v;
  const r = Math.round(k);
  return Math.abs(k - r) < eps && r >= 1 && r % 2 === 1 ? (r + 1) / 2 : null;
}

/** Two successive allowed frequencies of a tied string: f1 is their difference, and n of the lower one is fa/f1. */
export function fromSuccessive(fa: number, fb: number): { f1: number; n: number } {
  const f1 = Math.abs(fb - fa);
  return { f1: clean(f1), n: Math.round(Math.min(fa, fb) / f1) };
}

/** Node positions on a string tied at 0 and L in mode n: m·L/n, m = 0 … n. */
export const stringNodes = (L: number, n: number) => Array.from({ length: n + 1 }, (_, m) => clean((m * L) / n));

/** Antinode positions on a string tied at 0 and L in mode n: (m + ½)·L/n, m = 0 … n − 1. */
export const stringAntinodes = (L: number, n: number) => Array.from({ length: n }, (_, m) => clean(((m + 0.5) * L) / n));

// ---------------------------------------------------------------------------------------------------
// Beyond the Bagrut: a composite string (two pieces of different wave speed joined at O, both far ends tied)

/**
 * With a node at the joint, each piece is a string tied at both ends and both vibrate at the same f: the lowest
 * f at which both fit a whole number of loops, n1·v1/(2L1) = n2·v2/(2L2). Searches n1, n2 up to nMax.
 */
export function compositeNodeModes(L1: number, v1: number, L2: number, v2: number, fMax: number, nMax = 60): { f: number; n1: number; n2: number }[] {
  const out: { f: number; n1: number; n2: number }[] = [];
  for (let n1 = 1; n1 <= nMax; n1++) {
    const f = (n1 * v1) / (2 * L1);
    if (f > fMax + 1e-9) break;
    const n2 = (2 * L2 * f) / v2;
    if (Math.abs(n2 - Math.round(n2)) < 1e-9) out.push({ f: clean(f), n1, n2: Math.round(n2) });
  }
  return out;
}

/**
 * With an antinode at the joint, each piece has a node at its tied end and an antinode at O: f = (2m − 1)·v/(4L) in
 * each. Returns the common frequencies up to fMax (possibly none).
 */
export function compositeAntinodeModes(L1: number, v1: number, L2: number, v2: number, fMax: number, nMax = 200): number[] {
  const out: number[] = [];
  for (let m = 1; m <= nMax; m++) {
    const f = ((2 * m - 1) * v1) / (4 * L1);
    if (f > fMax + 1e-9) break;
    const k = (4 * L2 * f) / v2;
    const r = Math.round(k);
    if (Math.abs(k - r) < 1e-9 && r % 2 === 1) out.push(clean(f));
  }
  return out;
}
