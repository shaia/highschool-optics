/**
 * The measurement side of Snell's law, for lesson 3.2: readings of incidence and refraction angles,
 * the sin θ₂ – sin θ₁ graph, its best-fit line through the origin, and the index read from its slope.
 * Also the historical table of Ptolemy, the reversed path and the chain of parallel layers.
 *
 * Pure and unit-tested (tests/physics/snell-data.test.ts). Angles are in radians and measured from the
 * normal, as everywhere in chapter 3.
 */

import { deg, rad, snell } from './refraction';

/** One reading of the semicircular-block experiment: incidence angle θ₁ and refraction angle θ₂ [rad]. */
export interface Reading {
  th1: number;
  th2: number;
}

/** The points of the graph of sin θ₂ (vertical) against sin θ₁ (horizontal). */
export const sinPoints = (rs: readonly Reading[]): [number, number][] => rs.map((r) => [Math.sin(r.th1), Math.sin(r.th2)]);

/**
 * The least-squares line through the origin, y = a·x, for points (x, y): a = Σxy / Σx².
 * A line through the origin is the right model here: at θ₁ = 0 the ray does not bend, so θ₂ = 0.
 * Returns NaN for no points (or only x = 0).
 */
export function fitThroughOrigin(pts: readonly (readonly [number, number])[]): number {
  let sxy = 0;
  let sxx = 0;
  for (const [x, y] of pts) {
    sxy += x * y;
    sxx += x * x;
  }
  return sxx > 0 ? sxy / sxx : NaN;
}

/** Slope of a line through two points of a graph, as students read it off the best-fit line. */
export const slopeOf = (a: readonly [number, number], b: readonly [number, number]) => (b[1] - a[1]) / (b[0] - a[0]);

/**
 * Index of the second medium from the slope of sin θ₂ against sin θ₁: the law gives
 * sin θ₂ = (n₁/n₂)·sin θ₁, so the slope is n₁/n₂ and n₂ = n₁ / slope.
 */
export const indexFromSlope = (slope: number, n1 = 1) => n1 / slope;

/** The relative index of medium 2 with respect to medium 1, n₂₁ = n₂/n₁ = sin θ₁ / sin θ₂. */
export const relativeIndexOf = (n1: number, n2: number) => n2 / n1;

/** A protractor reading: the angle rounded to the nearest half degree, as read by eye [rad in, rad out]. */
export const readProtractor = (theta: number, stepDeg = 0.5) => rad(Math.round(deg(theta) / stepDeg) * stepDeg);

/**
 * The reading of the refraction angle in the experiment: the true angle from Snell's law, read on the
 * protractor, plus a reading error in degrees (0 for a careful reading). null beyond the critical angle.
 */
export function measuredTheta2(n1: number, n2: number, th1: number, errorDeg = 0): number | null {
  const t = snell(n1, n2, th1);
  if (t === null) return null;
  return readProtractor(t + rad(errorDeg));
}

/**
 * Light sent back along the refracted ray retraces its path: the angle it leaves at, back in the first
 * medium. Equal to th1 whenever the forward ray exists (reversibility of the light path).
 */
export function reversedAngle(n1: number, n2: number, th1: number): number | null {
  const t2 = snell(n1, n2, th1);
  if (t2 === null) return null;
  return snell(n2, n1, t2);
}

/**
 * A ray through a stack of parallel layers of indices ns[0], ns[1], …, entering the first boundary at
 * th1 from ns[0]. Since every boundary is parallel, n·sin θ is the same in every layer. Returns the angle
 * in each layer (the first is th1), with null from the first layer the ray cannot enter.
 */
export function layerAngles(ns: readonly number[], th1: number): (number | null)[] {
  const out: (number | null)[] = [th1];
  for (let i = 1; i < ns.length; i++) {
    const prev = out[i - 1];
    out.push(prev === null ? null : snell(ns[i - 1], ns[i], prev));
  }
  return out;
}

/**
 * Ptolemy's table of refraction from air into water (Optics, book V, c. 160 CE), in degrees: the angle
 * of incidence and the refracted angle he reports. The earliest surviving table of refraction. Its
 * differences fall by exactly ½° per row (8, 7½, 7, …), a sign that the table was smoothed to a rule.
 */
export const PTOLEMY_WATER: readonly (readonly [number, number])[] = [
  [10, 8],
  [20, 15.5],
  [30, 22.5],
  [40, 29],
  [50, 35],
  [60, 40.5],
  [70, 45.5],
  [80, 50],
];
