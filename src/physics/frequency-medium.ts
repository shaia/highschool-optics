/**
 * Lesson 7.2 (the wave speed, v = fλ): what the source sets, what the medium sets, and what follows.
 *
 * Built on the chapter's one-wave model (./harmonic):
 *
 *  - A source at x = 0 that starts at t = 0 (moving up) on a rope at rest: the wave occupies 0 ≤ x ≤ v·t and
 *    the rope beyond the front is still. After n periods the source has made n oscillations and the rope holds
 *    exactly n wavelengths, the first one at the front: in one period the front advances one wavelength.
 *  - Seen from one point: crests pass it once per period, each one λ behind the last, so in a time Δt the
 *    point sees f·Δt crests, a length f·Δt·λ of wave, which is the distance v·Δt the wave went.
 *  - A joint at x = J between rope 1 (speed v1) and rope 2 (speed v2): the joint moves at the incident
 *    wave's rhythm and drives rope 2 at it, so f is the same on both sides and λ2 = v2·T. The reflected wave
 *    is left out (as Bagrut questions do). Without it the rope would jump at the joint if the transmitted wave
 *    had its true amplitude τA (τ = 2v2/(v1 + v2), ./pulse; the incident and reflected waves together make it
 *    up), so the figures draw it with the incident amplitude A by default and report τA as beyond the Bagrut.
 *  - Light in a medium of index n: the frequency is the source's, v = c/n, so λ = λ0/n (λ0 in vacuum).
 *  - Lab tables: the wavelength of ultrasound in a water tank, and of a wave on a long spring, at six
 *    frequencies each, with a small deterministic scatter (./wave-speed `scatter`), so the text, the figure
 *    and the questions agree. A graph of λ against 1/f is a straight line through the origin whose slope is v.
 *  - A moving source (the BPhO 2015 challenge): in one period the source itself moves u·T, so the wavelength
 *    behind it is (c + u)/f and ahead of it (c − u)/f; a listener at rest hears c/λ.
 *
 * Units are the caller's: cm, s and cm/s on the grid figures; SI in the lab tables.
 */

import { bestLine, bestLineThroughOrigin } from './graph-lab';
import { displacementAt, featuresAt, harmonic, speedOf, type Feature, type Harmonic } from './harmonic';
import type { Fit } from './lens';
import { transmissionCoefficient } from './pulse';
import { SOUND } from './wave-basics';
import { scatter } from './wave-speed';

const TAU = 2 * Math.PI;

// ---------------------------------------------------------------------------------------------------
// A source that starts at t = 0

/** Where the front is at time t: v·t (0 before the start). */
export const frontAt = (w: Harmonic, t: number) => (t <= 0 ? 0 : speedOf(w) * t);

/** Displacement of the rope at x, time t, when the source at x = 0 started at t = 0 (still beyond the front). */
export const startedAt = (w: Harmonic, x: number, t: number) => (x < 0 || x > frontAt(w, t) + 1e-12 ? 0 : displacementAt(w, x, t));

/** Oscillations the source has made by time t: t/T. It is also the number of wavelengths on the rope. */
export const cyclesMade = (w: Harmonic, t: number) => Math.max(0, t) / w.T;

/** The stretch of rope made in the source's k-th period (k = 1, 2, …) at time t: [x_front − kλ, x_front − (k−1)λ]. */
export function periodSegment(w: Harmonic, k: number, t: number): [number, number] | null {
  const xf = frontAt(w, t);
  const a = xf - k * w.lambda;
  const b = xf - (k - 1) * w.lambda;
  if (b <= 1e-9) return null;
  return [Math.max(0, a), b];
}

/** Moment the front reaches x: x/v. */
export const arrivalAt = (w: Harmonic, x: number) => x / speedOf(w);

/** Times in [t0, t1] at which a crest is at x (only after the front has reached x). */
export function crestTimes(w: Harmonic, x: number, t0: number, t1: number): number[] {
  // phase 2π(t/T − x/λ) + φ0 = π/2 + 2πk  →  t = T·(1/4 − φ0/2π + x/λ + k)
  const base = w.T * (0.25 - w.phi0 / TAU + (w.dir * x) / w.lambda);
  const from = Math.max(t0, arrivalAt(w, x));
  const out: number[] = [];
  for (let k = Math.ceil((from - base) / w.T - 1e-9); base + k * w.T <= t1 + 1e-9; k++) out.push(clean(base + k * w.T));
  return out;
}

/** How many crests passed x between t0 and t1. */
export const crestsPassed = (w: Harmonic, x: number, t0: number, t1: number) => crestTimes(w, x, t0, t1).length;

/** Exact crests, troughs and rest points of the started wave at time t, on [x0, x1] and behind the front. */
export const startedFeatures = (w: Harmonic, t: number, x0: number, x1: number): { x: number; kind: Feature }[] =>
  featuresAt(w, t, Math.max(0, x0), Math.min(x1, frontAt(w, t))).filter((p) => p.x < frontAt(w, t) - 1e-9 || t <= 0);

// ---------------------------------------------------------------------------------------------------
// A joint between two ropes

export interface JointWave {
  /** amplitude of the incident wave */
  A: number;
  /** the source's period */
  T: number;
  /** speed in rope 1 (where the source is) and rope 2 */
  v1: number;
  v2: number;
  /** x of the joint */
  J: number;
}

export const jointWave = (A: number, T: number, v1: number, v2: number, J: number): JointWave => ({ A, T, v1, v2, J });

/** [λ1, λ2]: the same period on both sides, λ = v·T. */
export const jointWavelengths = (j: JointWave): [number, number] => [j.v1 * j.T, j.v2 * j.T];

/** Amplitude of the transmitted wave, τ·A (beyond the Bagrut). */
export const transmittedAmplitude = (j: JointWave) => j.A * transmissionCoefficient(j.v1, j.v2);

/** When the front reaches x. */
export const jointArrival = (j: JointWave, x: number) => (x <= j.J ? x / j.v1 : j.J / j.v1 + (x - j.J) / j.v2);

/** Where the front is at time t. */
export function jointFront(j: JointWave, t: number): number {
  if (t <= 0) return 0;
  const tJ = j.J / j.v1;
  return t <= tJ ? j.v1 * t : j.J + j.v2 * (t - tJ);
}

/**
 * The incident wave on rope 1 and the transmitted wave on rope 2, as harmonic waves (each valid on its side).
 * `trueAmplitude` gives the transmitted wave τA instead of A (see the header).
 */
export function jointParts(j: JointWave, trueAmplitude = false): [Harmonic, Harmonic] {
  const [l1, l2] = jointWavelengths(j);
  // rope 2: phase 2π(t/T − J/λ1 − (x − J)/λ2) = 2π(t/T − x/λ2) + 2πJ(1/λ2 − 1/λ1)
  const A2 = trueAmplitude ? transmittedAmplitude(j) : j.A;
  return [harmonic(j.A, l1, j.T), harmonic(A2, l2, j.T, 1, TAU * j.J * (1 / l2 - 1 / l1))];
}

/** Displacement at x, time t (reflected wave left out; the transmitted wave drawn with amplitude A). */
export function jointAt(j: JointWave, x: number, t: number): number {
  if (x < 0 || x > jointFront(j, t) + 1e-12) return 0;
  const [w1, w2] = jointParts(j);
  return displacementAt(x <= j.J ? w1 : w2, x, t);
}

/** Exact features on both ropes at time t, behind the front, on [x0, x1]. */
export function jointFeatures(j: JointWave, t: number, x0: number, x1: number): { x: number; kind: Feature; rope: 1 | 2 }[] {
  const [w1, w2] = jointParts(j);
  const xf = jointFront(j, t);
  const a = featuresAt(w1, t, Math.max(0, x0), Math.min(x1, j.J, xf)).map((p) => ({ ...p, rope: 1 as const }));
  const b = xf > j.J ? featuresAt(w2, t, Math.max(j.J, x0), Math.min(x1, xf)).map((p) => ({ ...p, rope: 2 as const })) : [];
  return [...a, ...b.filter((p) => p.x > j.J + 1e-9)].filter((p) => p.x < xf - 1e-9);
}

/** Full oscillations made by the particle at x by time t: (t − arrival)/T, 0 before the front arrives. */
export const oscillationsAt = (j: JointWave, x: number, t: number) => Math.max(0, t - jointArrival(j, x)) / j.T;

// ---------------------------------------------------------------------------------------------------
// Light in a medium

/** Wavelength of light in a medium of index n, from its wavelength λ0 in vacuum (air): λ0/n. */
export const lightWavelengthIn = (lambda0: number, n: number) => lambda0 / n;

// ---------------------------------------------------------------------------------------------------
// A moving source

/** Behind a source moving away from the listener at u: in one period the source moves u·T, so λ = (c + u)/f. */
export const wavelengthBehind = (c: number, u: number, f: number) => (c + u) / f;
/** Ahead of a source moving towards the listener at u: λ = (c − u)/f. */
export const wavelengthAhead = (c: number, u: number, f: number) => (c - u) / f;
/** What a listener at rest hears: the waves reach the ear at c, so f' = c/λ. */
export const heardFrequency = (c: number, lambda: number) => c / lambda;

// ---------------------------------------------------------------------------------------------------
// Lab tables: λ at six frequencies, and the line of λ against 1/f

export interface LambdaTable {
  /** frequencies set on the generator [Hz] */
  f: number[];
  /** measured wavelengths [m] */
  lambda: number[];
  /** the true speed [m/s] */
  v: number;
}

const round = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(9));

/** Ultrasound in a water tank: f 20–60 kHz, λ read to 0.1 mm (by counting ten wavelengths with a sliding receiver). */
function ultrasound(): LambdaTable {
  const v = SOUND.water;
  const f = [20e3, 25e3, 30e3, 40e3, 50e3, 60e3];
  const lambda = f.map((x, k) => round((v / x) * (1 + 0.015 * scatter(k, 7)), 1e-4));
  return { f, lambda, v };
}

/** A long spring driven at one end, its far end in a damper: λ read off a photo to the centimetre. */
function spring(v: number, seed: number): LambdaTable {
  const f = [1, 1.5, 2, 2.5, 3, 4];
  const lambda = f.map((x, k) => round((v / x) * (1 + 0.025 * scatter(k, seed)), 0.01));
  return { f, lambda, v };
}

export const LABS = {
  ultrasound: ultrasound(),
  /** the spring as it hangs */
  spring: spring(3, 11),
  /** the same spring stretched further: the medium changed, the wave is faster */
  springTight: spring(4.5, 23),
} as const;
export type LabId = keyof typeof LABS;

/** Best line of λ against 1/f: slope = v, intercept ≈ 0. */
export const lambdaLine = (t: LambdaTable): Fit =>
  bestLine(
    t.f.map((x) => 1 / x),
    t.lambda,
  );

/** The same, forced through the origin. */
export const lambdaSlopeThroughOrigin = (t: LambdaTable) =>
  bestLineThroughOrigin(
    t.f.map((x) => 1 / x),
    t.lambda,
  );

/** The products f·λ of each reading (each one an estimate of v). */
export const products = (t: LambdaTable) => t.f.map((x, i) => x * t.lambda[i]);

// ---------------------------------------------------------------------------------------------------

function clean(x: number): number {
  const r = Math.round(x * 1e9) / 1e9;
  return Math.abs(r - x) < 1e-9 ? (r === 0 ? 0 : r) : x;
}
