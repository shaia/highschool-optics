/**
 * Lesson 4.3: the lens equation at work, in the course's "real is positive" convention (see lens.ts).
 *
 * lens.ts has the equation itself (imageDistance, objectDistance, focalLength, magnification), the line
 * fit (fitLine, focalFromReciprocals) and the fixed object–screen distance (lensPositionsForScreen,
 * besselFocal). This file adds what the lesson's bench and its graphs need on top of them: the blur a
 * screen shows when it is not at the image, a deterministic "measured" data set, the two straight-line
 * graphs of the measurements, and the magnification written through f.
 *
 * Units: whatever the caller uses (the lesson uses centimetres), as long as they are consistent.
 */

import { fitLine, imageDistance, type Fit } from './lens';

/** An object distance and an image distance, as measured on the bench. */
export type Pair = readonly [number, number];

/** m = f/(f − u): the magnification straight from the object distance, without computing v first. */
export function magnificationAt(u: number, f: number): number {
  if (Math.abs(u - f) < 1e-12 * Math.max(1, Math.abs(f))) return Infinity;
  return f / (f - u);
}

/**
 * The object and image distances that give magnification m (signed): u = f(1 − 1/m), v = f(1 − m).
 * A projector that must enlarge 25 times inverted asks for m = −25.
 */
export function distancesForMagnification(m: number, f: number): { u: number; v: number } {
  return { u: f * (1 - 1 / m), v: f * (1 - m) };
}

/**
 * Diameter of the blur spot on a screen at distance s behind the lens, for an on-axis object point at u
 * and a lens of aperture (diameter) a. The cone of light that fills the lens converges to the image at v
 * and spreads again past it, so the spot is a·|1 − s/v|: zero at s = v. For a virtual image (v < 0) the
 * light already diverges and the spot is larger than the lens; for an object at F it stays a.
 */
export function blurDiameter(u: number, f: number, s: number, a: number): number {
  const v = imageDistance(u, f);
  if (!Number.isFinite(v)) return a;
  return a * Math.abs(1 - s / v);
}

/**
 * The fixed reading errors of the sample run (cm): a student who focuses by eye lands a few millimetres
 * off, sometimes before the image, sometimes past it. Fixed, so the lesson's numbers never change.
 */
export const READING_ERRORS = [0.4, -0.5, 0.3, -0.3, 0.2, -0.2, 0.5, -0.4] as const;

/**
 * A deterministic measured run: for each object distance, the image distance the student writes down,
 * the true v plus READING_ERRORS[k], rounded to the millimetre. Object distances inside f (no real
 * image) are skipped.
 */
export function sampleRun(f: number, us: readonly number[]): Pair[] {
  const out: Pair[] = [];
  us.forEach((u, k) => {
    const v = imageDistance(u, f);
    if (!(v > 0) || !Number.isFinite(v)) return;
    const read = v + READING_ERRORS[k % READING_ERRORS.length];
    out.push([u, Math.round(read * 10) / 10]);
  });
  return out;
}

/** The points of the linear graph 1/v against 1/u. */
export const reciprocalPoints = (pairs: readonly Pair[]): Pair[] => pairs.map(([u, v]) => [1 / u, 1 / v]);

/** The points of the linear graph uv against u + v (its slope is f, since uv = f(u + v)). */
export const productSumPoints = (pairs: readonly Pair[]): Pair[] => pairs.map(([u, v]) => [u + v, u * v]);

/** Where a fitted line meets the axes: x where y = 0, and y at x = 0. */
export function intercepts(fit: Fit): { x: number; y: number } {
  return { x: -fit.intercept / fit.slope, y: fit.intercept };
}

/** The focal length from the uv against u + v graph: the slope of the fitted line. */
export function focalFromProductSum(pairs: readonly Pair[]): Fit & { f: number } {
  const fit = fitLine(productSumPoints(pairs));
  return { ...fit, f: fit.slope };
}

/** The smallest object–screen distance that still gives a sharp image on the screen: 4f, with u = v = 2f. */
export const minScreenDistance = (f: number) => 4 * f;
