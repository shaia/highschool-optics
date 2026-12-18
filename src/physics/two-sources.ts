/**
 * Lesson 7.4: two periodic waves of the same frequency that meet at a point.
 *
 * Two sources that oscillate together ("in phase") send waves of wavelength λ to a point P at distances d1 and d2.
 * The wave from the farther source arrives later by (d2 − d1)/v, so at P the two oscillations differ in phase by
 * Δφ = 2π·Δd/λ, with Δd = d2 − d1 the path difference. A whole number of wavelengths (Δd = nλ) gives constructive
 * interference at P, an odd number of half wavelengths (Δd = (n + ½)λ) destructive interference. This is the rule
 * of the two-slit experiment (chapter 9); on a rope the same thing happens when a second source sits Δd further
 * along than the first.
 *
 * Built on ./harmonic: the oscillation that a source at distance d causes at P is `arrivingAt(A, λ, T, d)` read at
 * x = 0, so `sumAt`, `historyOf` and `resultantAmplitude` from harmonic apply unchanged.
 */
import { harmonic, phaseDiff, resultantAmplitude, type Harmonic } from './harmonic';

export type Pt = readonly [number, number];

/** Straight-line distance between two points. */
export const distance = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Path difference d2 − d1 from the sources S1, S2 to the point P (signed: positive when S2 is farther). */
export const pathDifference = (s1: Pt, s2: Pt, p: Pt) => clean(distance(s2, p) - distance(s1, p));

/**
 * The oscillation that a source at distance d (oscillating as A·sin(2πt/T) itself) causes at the point, as a
 * harmonic read at x = 0: y(t) = A·sin(2π(t/T − d/λ)). Two of these share x = 0, so sumAt(waves, 0, t) is the
 * point's displacement.
 */
export const arrivingAt = (A: number, lambda: number, T: number, d: number, phi0 = 0): Harmonic => harmonic(A, lambda, T, 1, phi0 - phaseDiff(d, lambda));

/** Δd in wavelengths, Δd/λ: the number of periods by which one wave lags the other at the point. */
export const pathCycles = (dd: number, lambda: number) => clean(dd / lambda);

export interface PathVerdict {
  kind: 'constructive' | 'destructive' | 'partial';
  /** for constructive: Δd = nλ; for destructive: Δd = (n + ½)λ; n ≥ 0 counts |Δd| */
  n: number | null;
}

/** Constructive when |Δd| = nλ, destructive when |Δd| = (n + ½)λ (sources in phase), within eps wavelengths. */
export function pathKind(dd: number, lambda: number, eps = 1e-9): PathVerdict {
  const c = Math.abs(dd) / lambda;
  const whole = Math.round(c);
  if (Math.abs(c - whole) < eps) return { kind: 'constructive', n: whole };
  const half = Math.round(c - 0.5);
  if (Math.abs(c - 0.5 - half) < eps) return { kind: 'destructive', n: half };
  return { kind: 'partial', n: null };
}

/** Amplitude of the point's oscillation when two in-phase sources of amplitudes A1, A2 are at d1, d2. */
export const amplitudeFromPaths = (A1: number, A2: number, d1: number, d2: number, lambda: number) =>
  resultantAmplitude(A1, A2, phaseDiff(d2 - d1, lambda));

/**
 * Two sources on one rope (or one line), D apart: at every point beyond both of them |Δd| = D, so the whole stretch
 * there is constructive, destructive or in between together. Returns that verdict.
 */
export const beyondBoth = (D: number, lambda: number) => pathKind(D, lambda);

/** Lowest frequencies (up to fMax) at which a path difference Δd is constructive: f = n·v/|Δd|, n = 1, 2, … */
export function constructiveFrequencies(dd: number, v: number, fMax: number): number[] {
  const out: number[] = [];
  for (let n = 1; (n * v) / Math.abs(dd) <= fMax + 1e-9; n++) out.push(clean((n * v) / Math.abs(dd)));
  return out;
}

/** The same for destructive: f = (n + ½)·v/|Δd|, n = 0, 1, … */
export function destructiveFrequencies(dd: number, v: number, fMax: number): number[] {
  const out: number[] = [];
  for (let n = 0; ((n + 0.5) * v) / Math.abs(dd) <= fMax + 1e-9; n++) out.push(clean(((n + 0.5) * v) / Math.abs(dd)));
  return out;
}

function clean(x: number): number {
  const r = Math.round(x * 1e9) / 1e9;
  return Math.abs(r - x) < 1e-9 ? (r === 0 ? 0 : r) : x;
}
