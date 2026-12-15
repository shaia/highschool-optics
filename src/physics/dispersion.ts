/**
 * Dispersion physics for lesson 4.6, pure and unit-tested (tests/physics/dispersion.test.ts).
 *
 * The index of a transparent material depends on the colour of the light (Cauchy's fit, CAUCHY in
 * refraction.ts). Everything here is built on snell(), prism() and slabShift(): a colour is only a label
 * that picks an index. The course does not use the wave model before chapter 8, so a colour's `nm` is
 * used as a name ("red light, about 700 nm"), never as a wavelength in a formula shown to the student.
 *
 * Angles are in radians. The rainbow functions follow the ray of Descartes: into a round drop, k
 * reflections inside, and out again.
 */

import { C, CAUCHY, COLOURS, cauchy, prism, slabShift, snell, type Colour } from './refraction';
import type { Vec2 } from './vec';

export type Material = keyof typeof CAUCHY;
export type ColourId = Colour['id'];

export const colour = (id: ColourId): Colour => COLOURS.find((c) => c.id === id)!;

/** Index of a material for a colour (by id) or for a colour name in nm. */
export const indexFor = (m: Material, c: ColourId | number) => cauchy(CAUCHY[m], typeof c === 'number' ? c : colour(c).nm);

/** Speed of light of one colour in a material, v = c/n(colour). In vacuum every colour moves at C. */
export const speedFor = (m: Material, c: ColourId | number) => C / indexFor(m, c);

/**
 * n as a function of the colour (nm), ready for a dispersive Body of traceRay. `stretch` > 1 widens the
 * spread about the index at `refNm`, so a figure can show a fan that is real in kind but too thin to see
 * at its true size; stretch = 1 is the material itself.
 */
export function dispersiveIndex(m: Material, stretch = 1, refNm = 550): (nm: number) => number {
  const n0 = cauchy(CAUCHY[m], refNm);
  return (nm: number) => n0 + stretch * (cauchy(CAUCHY[m], nm) - n0);
}

/**
 * Angle between the red and the violet ray after one refraction from a medium of index n0 at incidence
 * theta: θ_red − θ_violet (positive when the violet index is larger). null if either ray is totally
 * reflected.
 */
export function splitAngle(nRed: number, nViolet: number, theta: number, n0 = 1): number | null {
  const r = snell(n0, nRed, theta);
  const v = snell(n0, nViolet, theta);
  if (r === null || v === null) return null;
  return r - v;
}

/** Angle between the red and the violet ray leaving a prism, δ_violet − δ_red; null if either does not leave. */
export function prismSplit(A: number, nRed: number, nViolet: number, i1: number, n0 = 1): number | null {
  const r = prism(A, nRed, i1, n0).deviation;
  const v = prism(A, nViolet, i1, n0).deviation;
  if (r === null || v === null) return null;
  return v - r;
}

export interface SlabSplit {
  /** distance between the red and violet exit points, along the second face */
  along: number;
  /** perpendicular distance between the two exit rays, which are parallel */
  across: number;
}

/**
 * A white ray through a parallel-sided slab of thickness t: the colours separate inside, and each leaves
 * parallel to the incoming ray, so the exit rays are parallel to one another. `across` is the difference
 * of the two lateral shifts, slabShift(violet) − slabShift(red) = along·cos θ.
 */
export function slabSplit(t: number, nRed: number, nViolet: number, theta: number, n0 = 1): SlabSplit {
  const rR = snell(n0, nRed, theta)!;
  const rV = snell(n0, nViolet, theta)!;
  return {
    along: t * (Math.tan(rR) - Math.tan(rV)),
    across: slabShift(t, nViolet, theta, n0) - slabShift(t, nRed, theta, n0),
  };
}

/* --------------------------------------------------------------- the rainbow */

/** Total turn of a ray through a sphere: incidence i, k internal reflections, D = 2(i − r) + k(π − 2r). */
export function dropDeviation(n: number, i: number, k = 1): number {
  const r = Math.asin(Math.sin(i) / n);
  return 2 * (i - r) + k * (Math.PI - 2 * r);
}

/**
 * The angle at which an observer with the Sun at their back sees the light of this ray: the angle between
 * the direction to the drop and the antisolar point (the shadow of the observer's head). For k = 1 it is
 * 4r − 2i.
 */
export function viewAngle(n: number, i: number, k = 1): number {
  return Math.PI - Math.acos(Math.cos(dropDeviation(n, i, k)));
}

/** The incidence at which the view angle is stationary, cos² i = (n² − 1)/(k(k + 2)): the rays bunch there. */
export const rainbowIncidence = (n: number, k = 1) => Math.acos(Math.sqrt((n * n - 1) / (k * (k + 2))));

/** The angular radius of the rainbow of order k: ~42° for red and ~40.6° for violet in water when k = 1. */
export const rainbowAngle = (n: number, k = 1) => viewAngle(n, rainbowIncidence(n, k), k);

export interface DropPath {
  /** entry point, the k reflection points, exit point */
  points: Vec2[];
  /** unit direction of the ray after it leaves the drop */
  exitDir: Vec2;
  /** incidence and refraction angles (the same at every meeting with the surface) */
  i: number;
  r: number;
}

/**
 * A ray of sunlight moving along +x at height b meets a round drop of radius R centred at the origin and
 * leaves after k reflections inside. Each chord inside turns the polar angle of the meeting point by
 * −(π − 2r), so for b > 0 the ray goes clockwise around the drop.
 */
export function dropPath(n: number, b: number, R = 1, k = 1): DropPath {
  const i = Math.asin(b / R);
  const r = Math.asin(Math.sin(i) / n);
  const points: Vec2[] = [];
  let a = Math.PI - i;
  for (let j = 0; j <= k + 1; j++) {
    points.push([R * Math.cos(a), R * Math.sin(a)]);
    if (j <= k) a -= Math.PI - 2 * r;
  }
  // the direction inside, along the last chord, refracted out through the surface (vector Snell)
  const p = points[k];
  const q = points[k + 1];
  const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const d: Vec2 = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];
  const out: Vec2 = [q[0] / R, q[1] / R];
  const cosI = d[0] * out[0] + d[1] * out[1];
  const eta = n;
  const cosT = Math.sqrt(Math.max(0, 1 - eta * eta * (1 - cosI * cosI)));
  const e: Vec2 = [eta * d[0] + (cosT - eta * cosI) * out[0], eta * d[1] + (cosT - eta * cosI) * out[1]];
  const el = Math.hypot(e[0], e[1]);
  return { points, exitDir: [e[0] / el, e[1] / el], i, r };
}
